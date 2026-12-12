import type { ManualEntry, Project, Reading, ReadingState, SourceRef, SourceType, WatchEntry } from '../types.js';

/**
 * Source readings and the watch list. Both come from shared data, so every field is checked and
 * clamped here; a bad entry is dropped, never thrown on.
 */

export const SOURCE_LABEL: Record<SourceType | 'manual', string> = {
  github: 'GitHub',
  netlify: 'Netlify',
  artifact: 'Artifact',
  'claude-project': 'Claude project',
  manual: 'Logged by you',
};

/** A row shows at most this many readings. */
export const MAX_READINGS = 8;

const STATES: readonly ReadingState[] = ['ok', 'warn', 'error', 'idle'];
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const isType = (v: unknown): v is Reading['type'] => typeof v === 'string' && v in SOURCE_LABEL;

/** Only https links leave the board. */
function safeUrl(v: unknown): string | undefined {
  const s = text(v, 500);
  try { return s && new URL(s).protocol === 'https:' ? s : undefined; } catch { return undefined; }
}

/** The row's readings, newest-checked first. */
export function readings(p: Project): Reading[] {
  if (!Array.isArray(p.sources)) return [];
  const out = p.sources.flatMap((v): Reading[] => {
    const r = record(v);
    if (!r || !isType(r.type)) return [];
    const summary = text(r.summary, 200);
    const label = text(r.label, 80);
    if (!summary && !label) return [];
    const state = STATES.includes(r.state as ReadingState) ? (r.state as ReadingState) : 'idle';
    const url = safeUrl(r.url);
    const activityAt = text(r.activityAt, 40);
    const checkedAt = text(r.checkedAt, 40);
    return [{ type: r.type, label, state, summary, ...(url ? { url } : {}), ...(activityAt ? { activityAt } : {}), ...(checkedAt ? { checkedAt } : {}) }];
  });
  return out.slice(0, MAX_READINGS);
}

/** Newest `checkedAt` across the row's readings (ISO), or null. */
export function lastChecked(list: readonly Reading[]): string | null {
  return list.reduce<string | null>((m, r) => (r.checkedAt && (!m || r.checkedAt > m) ? r.checkedAt : m), null);
}

export function toSourceRef(v: unknown): SourceRef | null {
  const r = record(v);
  if (!r) return null;
  if (r.type === 'github') { const repo = text(r.repo, 140); return /^[\w.-]+\/[\w.-]+$/.test(repo) ? { type: 'github', repo } : null; }
  if (r.type === 'netlify') { const site = text(r.site, 140); return site ? { type: 'netlify', site } : null; }
  if (r.type === 'artifact') { const url = safeUrl(r.url); return url ? { type: 'artifact', url } : null; }
  if (r.type === 'claude-project') { const name = text(r.name, 140); return name ? { type: 'claude-project', name } : null; }
  return null;
}

/** A `watch/{id}` doc, or null when it can't be read. */
export function toWatch(id: string, data: unknown): WatchEntry | null {
  const r = record(data);
  if (!r) return null;
  const name = text(r.name, 140);
  const projectId = typeof r.projectId === 'string' && r.projectId ? r.projectId : null;
  if (!name && !projectId) return null;
  const sources = Array.isArray(r.sources) ? r.sources.map(toSourceRef).filter((s): s is SourceRef => s !== null) : [];
  return { id, projectId, name: name || projectId || id, sources, addedAt: text(r.addedAt, 40) };
}

/** Row ids on the watch list. */
export function watchedIds(watch: readonly WatchEntry[] | null): ReadonlySet<string> {
  return new Set((watch ?? []).flatMap((w) => (w.projectId ? [w.projectId] : [])));
}

export const ENTRY_MAX = 280;
const ENTRY_STATES = ['active', 'blocked', 'parked'] as const;

/** An `entries/{id}` doc, or null when it can't be read. */
export function toEntry(id: string, data: unknown): ManualEntry | null {
  const r = record(data);
  if (!r) return null;
  const projectId = text(r.projectId, 140);
  const body = text(r.text, ENTRY_MAX);
  const at = text(r.at, 40);
  if (!projectId || !body || !at) return null;
  const nextStep = text(r.nextStep, 160);
  const state = ENTRY_STATES.find((s) => s === r.state);
  return { id, projectId, text: body, at, ...(nextStep ? { nextStep } : {}), ...(state ? { state } : {}) };
}

/** Entries the rundown hasn't folded into the row yet (logged after the row's last write), newest first. */
export function pendingEntries(p: Project, entries: readonly ManualEntry[] | null): ManualEntry[] {
  const since = typeof p.updatedAt === 'string' ? p.updatedAt : '';
  return (entries ?? []).filter((e) => e.projectId === p.id && e.at > since).sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** A pending entry as a Sources line. */
export function entryReading(e: ManualEntry): Reading {
  const extra = [e.nextStep ? `Next: ${e.nextStep}` : '', e.state ? `State: ${e.state}` : ''].filter(Boolean).join(' · ');
  return { type: 'manual', label: '', state: 'idle', summary: extra ? `${e.text} · ${extra}` : e.text, activityAt: e.at.slice(0, 10) };
}

/** Parses what a viewer typed for a gate; returns the ref or a one-line reason. */
export function parseSourceInput(type: SourceType, raw: string): SourceRef | string {
  const v = raw.trim();
  if (type === 'github') {
    const m = v.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
    return /^[\w.-]+\/[\w.-]+$/.test(m) ? { type, repo: m } : 'Use owner/name, like ericthayer/rundown-studio.';
  }
  if (type === 'artifact') {
    try { const u = new URL(v); if (u.protocol === 'https:' && u.hostname === 'claude.ai') return { type, url: u.href }; } catch { /* fall through */ }
    return 'Paste the artifact\u2019s claude.ai link.';
  }
  if (!v) return type === 'netlify' ? 'Enter the Netlify site name.' : 'Enter the Claude project name.';
  return type === 'netlify' ? { type, site: v.slice(0, 140) } : { type, name: v.slice(0, 140) };
}

export const sameRef = (a: SourceRef, b: SourceRef): boolean => JSON.stringify(a) === JSON.stringify(b);
