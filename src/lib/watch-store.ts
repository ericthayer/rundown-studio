/**
 * The `watch` collection: rows the rundown reads on every run, written only by this page. Check-ins
 * and the scheduled rundown read it and never write it.
 */
import type { ArtifactDb, Project, SourceRef, WatchEntry } from '../types.js';
import { store } from '../store.js';
import { sameRef, toWatch } from '../domain/sources.js';

export const WATCH = 'watch';

let db: ArtifactDb | null = null;

/** Subscribes to the watch list. A dead listener reports an empty list, never throws. */
export function connectWatch(next: ArtifactDb): void {
  db = next;
  db.collection(WATCH).onSnapshot((s) => {
    const watch: WatchEntry[] = [];
    for (const d of s.docs) {
      let data: unknown;
      try { data = d.data(); } catch { data = undefined; }
      const w = toWatch(d.id, data);
      if (w) watch.push(w);
    }
    store.set({ watch });
  }, () => store.set({ watch: [] }));
}

/**
 * Adds a row to the watch list or takes it off, and mirrors the change at once (the snapshot follows).
 * Rejects when the board refuses; the list on screen is put back.
 */
export async function setWatched(p: Project, on: boolean): Promise<void> {
  const kept = (store.state.watch ?? []).find((w) => w.id === p.id);
  await write(p, on ? { id: p.id, projectId: p.id, name: p.name, sources: kept?.sources ?? [], addedAt: kept?.addedAt || new Date().toISOString() } : null);
}

/** Adds a source to a row (watching it too). Adding one it already has changes nothing. */
export async function addSource(p: Project, ref: SourceRef): Promise<void> {
  const kept = (store.state.watch ?? []).find((w) => w.id === p.id);
  const sources = kept?.sources ?? [];
  if (kept && sources.some((s) => sameRef(s, ref))) return;
  await write(p, { id: p.id, projectId: p.id, name: p.name, sources: [...sources, ref], addedAt: kept?.addedAt || new Date().toISOString() });
}

async function write(p: Project, entry: WatchEntry | null): Promise<void> {
  if (!db) throw new Error('no db');
  const before = store.state.watch;
  const rest = (before ?? []).filter((w) => w.id !== p.id);
  store.set({ watch: entry ? [entry, ...rest] : rest });
  try {
    const ref = db.collection(WATCH).doc(p.id);
    if (entry) { const { id: _id, ...doc } = entry; await ref.set(doc as unknown as Record<string, unknown>); } else await ref.delete();
  } catch (e) {
    store.set({ watch: before });
    throw e;
  }
}
