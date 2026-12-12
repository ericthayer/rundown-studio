import type { Project, Reading, ReadingState, SourceRef, SourceType, WatchEntry } from '../types.js';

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
