/**
 * The `entries` collection: updates logged by hand on the board, written only by this page. The
 * scheduled rundown folds each one into its row; check-ins read them and never write them.
 */
import type { ArtifactDb, ManualEntry, Project } from '../types.js';
import { store } from '../store.js';
import { toEntry } from '../domain/sources.js';

export const ENTRIES = 'entries';

let db: ArtifactDb | null = null;

/** Subscribes to logged updates. A dead listener reports none, never throws. */
export function connectEntries(next: ArtifactDb): void {
  db = next;
  db.collection(ENTRIES).onSnapshot((s) => {
    const entries: ManualEntry[] = [];
    for (const d of s.docs) {
      let data: unknown;
      try { data = d.data(); } catch { data = undefined; }
      const e = toEntry(d.id, data);
      if (e) entries.push(e);
    }
    store.set({ entries: entries.sort((a, b) => (a.at < b.at ? 1 : -1)) });
  }, () => store.set({ entries: [] }));
}

/** Logs one update and mirrors it at once (the snapshot follows). Rejects when the board refuses. */
export async function logEntry(p: Project, fields: Pick<ManualEntry, 'text' | 'nextStep' | 'state'>): Promise<ManualEntry> {
  if (!db) throw new Error('no db');
  const at = new Date().toISOString();
  const entry: ManualEntry = { id: `${p.id}-${at.replace(/\D/g, '')}`, projectId: p.id, text: fields.text, at,
    ...(fields.nextStep ? { nextStep: fields.nextStep } : {}), ...(fields.state ? { state: fields.state } : {}) };
  const { id, ...doc } = entry;
  await db.collection(ENTRIES).doc(id).set(doc as unknown as Record<string, unknown>);
  store.set({ entries: [entry, ...(store.state.entries ?? []).filter((e) => e.id !== id)] });
  return entry;
}
