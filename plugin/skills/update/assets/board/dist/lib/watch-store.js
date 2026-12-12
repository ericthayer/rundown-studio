import { store } from '../store.js';
import { toWatch } from '../domain/sources.js';
export const WATCH = 'watch';
let db = null;
/** Subscribes to the watch list. A dead listener reports an empty list, never throws. */
export function connectWatch(next) {
    db = next;
    db.collection(WATCH).onSnapshot((s) => {
        const watch = [];
        for (const d of s.docs) {
            let data;
            try {
                data = d.data();
            }
            catch {
                data = undefined;
            }
            const w = toWatch(d.id, data);
            if (w)
                watch.push(w);
        }
        store.set({ watch });
    }, () => store.set({ watch: [] }));
}
/**
 * Adds a row to the watch list or takes it off, and mirrors the change at once (the snapshot follows).
 * Rejects when the board refuses; the list on screen is put back.
 */
export async function setWatched(p, on) {
    if (!db)
        throw new Error('no db');
    const before = store.state.watch;
    const rest = (before ?? []).filter((w) => w.id !== p.id);
    const kept = (before ?? []).find((w) => w.id === p.id);
    const entry = { id: p.id, projectId: p.id, name: p.name, sources: kept?.sources ?? [], addedAt: kept?.addedAt || new Date().toISOString() };
    store.set({ watch: on ? [entry, ...rest] : rest });
    try {
        const ref = db.collection(WATCH).doc(p.id);
        if (on) {
            const { id: _id, ...doc } = entry;
            await ref.set(doc);
        }
        else
            await ref.delete();
    }
    catch (e) {
        store.set({ watch: before });
        throw e;
    }
}
