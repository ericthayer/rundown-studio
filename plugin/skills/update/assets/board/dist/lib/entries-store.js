import { store } from '../store.js';
import { toEntry } from '../domain/sources.js';
export const ENTRIES = 'entries';
let db = null;
/** Subscribes to logged updates. A dead listener reports none, never throws. */
export function connectEntries(next) {
    db = next;
    db.collection(ENTRIES).onSnapshot((s) => {
        const entries = [];
        for (const d of s.docs) {
            let data;
            try {
                data = d.data();
            }
            catch {
                data = undefined;
            }
            const e = toEntry(d.id, data);
            if (e)
                entries.push(e);
        }
        store.set({ entries: entries.sort((a, b) => (a.at < b.at ? 1 : -1)) });
    }, () => store.set({ entries: [] }));
}
/** Logs one update and mirrors it at once (the snapshot follows). Rejects when the board refuses. */
export async function logEntry(p, fields) {
    if (!db)
        throw new Error('no db');
    const at = new Date().toISOString();
    const entry = { id: `${p.id}-${at.replace(/\D/g, '')}`, projectId: p.id, text: fields.text, at,
        ...(fields.nextStep ? { nextStep: fields.nextStep } : {}), ...(fields.state ? { state: fields.state } : {}) };
    const { id, ...doc } = entry;
    await db.collection(ENTRIES).doc(id).set(doc);
    store.set({ entries: [entry, ...(store.state.entries ?? []).filter((e) => e.id !== id)] });
    return entry;
}
