import type { Project, Reading } from '../types.js';
import { store } from '../store.js';
import { SOURCE, ICON, UI } from '../lib/icons.js';
import { h, icon } from '../lib/dom.js';
import { ago } from '../lib/dates.js';
import { SOURCE_LABEL, entryReading, lastChecked, pendingEntries, readings } from '../domain/sources.js';
import { openAddSource, openLogUpdate } from './source-dialogs.js';
import { setWatched } from '../lib/watch-store.js';
import { toast } from '../lib/toast.js';

const STATE_LABEL: Record<Reading['state'], string> = { ok: 'Up to date', warn: 'Needs a look', error: "Couldn't read", idle: 'Nothing new' };

/** Watch or stop watching a row, with a toast either way. */
export async function toggleWatch(p: Project, on: boolean): Promise<void> {
  try {
    await setWatched(p, on);
    toast({ tone: 'ok', key: `watch:${p.id}`, text: on ? `Watching ${p.name}. The next rundown reads it even when it's parked or stale.` : `Stopped watching ${p.name}.`,
      action: { label: 'Undo', run: () => toggleWatch(p, !on) } });
  } catch {
    toast({ tone: 'error', key: `watch:${p.id}`, text: on ? `Couldn't add ${p.name} to the watch list.` : `Couldn't take ${p.name} off the watch list.` });
  }
}

function line(r: Reading): HTMLLIElement {
  const when = r.state === 'error' ? 'Failed' : r.activityAt ? ago(r.activityAt) : r.state === 'warn' ? 'Needs a look' : '';
  return h('li', { class: 'srcl' },
    h('span', { class: 'src-g', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${SOURCE[r.type]}</svg>` }),
    h('span', { class: 'src-t' },
      h('b', {}, SOURCE_LABEL[r.type]), r.label ? h('span', { class: 'src-ref' }, ` ${r.label}`) : null,
      r.summary ? h('span', { class: 'src-s' }, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.summary) : r.summary) : null),
    h('span', { class: 'src-r' }, h('i', { class: `src-dot ${r.state}`, role: 'img', 'aria-label': STATE_LABEL[r.state], title: STATE_LABEL[r.state] }), when));
}

/**
 * Sources section on the next-step card: one line per source the rundown read, plus the Watch toggle.
 * The card re-renders on the toggle; focus follows the button by its `data-fk`.
 */
export function sourcesSection(p: Project, watched: boolean): HTMLElement {
  const read = readings(p);
  const checked = lastChecked(read);
  const list = [...pendingEntries(p, store.state.entries).map(entryReading), ...read];
  const next = store.state.meta.nextRun;
  const when = [checked ? `Checked ${ago(checked)}` : null, next ? `next ${next}` : null].filter(Boolean).join(' · ');
  const hid = `src-${p.id}`;
  const empty = watched ? 'Watched. The next rundown reads it, even when it’s parked or stale.'
    : 'No readings yet. Active and blocked rows are read on every rundown; watch a row to keep reading it when it’s parked or stale.';
  return h('section', { class: 'src', 'aria-labelledby': hid },
    h('h4', { id: hid }, 'Sources', when ? h('small', {}, when) : null),
    list.length ? h('ul', {}, list.map(line)) : h('p', { class: 'src-empty' }, empty),
    h('div', { class: 'src-act' },
      h('button', { class: 'sbtn', type: 'button', 'data-fk': `src-add:${p.id}`, 'aria-haspopup': 'dialog', onclick: () => openAddSource(p) }, icon(UI.plus), 'Add source'),
      h('button', { class: 'sbtn', type: 'button', 'data-fk': `src-log:${p.id}`, 'aria-haspopup': 'dialog', onclick: () => openLogUpdate(p) }, icon(SOURCE.manual), 'Log update'),
      h('button', { class: 'sbtn', type: 'button', 'data-fk': `watch:${p.id}`, 'aria-pressed': String(watched),
        onclick: () => void toggleWatch(p, !watched) },
      icon(ICON.watching), watched ? 'Watching' : 'Watch')));
}
