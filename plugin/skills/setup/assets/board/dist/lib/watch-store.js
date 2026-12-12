import { store } from '../store.js';
import { sameRef, toWatch } from '../domain/sources.js';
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
    const kept = (store.state.watch ?? []).find((w) => w.id === p.id);
    await write(p, on ? { id: p.id, projectId: p.id, name: p.name, sources: kept?.sources ?? [], addedAt: kept?.addedAt || new Date().toISOString() } : null);
}
/** Adds a source to a row (watching it too). Adding one it already has changes nothing. */
export async function addSource(p, ref) {
    const kept = (store.state.watch ?? []).find((w) => w.id === p.id);
    const sources = kept?.sources ?? [];
    if (kept && sources.some((s) => sameRef(s, ref)))
        return;
    await write(p, { id: p.id, projectId: p.id, name: p.name, sources: [...sources, ref], addedAt: kept?.addedAt || new Date().toISOString() });
}
async function write(p, entry) {
    if (!db)
        throw new Error('no db');
    const before = store.state.watch;
    const rest = (before ?? []).filter((w) => w.id !== p.id);
    store.set({ watch: entry ? [entry, ...rest] : rest });
    try {
        const ref = db.collection(WATCH).doc(p.id);
        if (entry) {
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
