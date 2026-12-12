import type { ManualEntry, Project, SourceType } from '../types.js';
import { store } from '../store.js';
import { h, icon } from '../lib/dom.js';
import { SOURCE } from '../lib/icons.js';
import { ENTRY_MAX, SOURCE_LABEL, parseSourceInput } from '../domain/sources.js';
import { addSource } from '../lib/watch-store.js';
import { logEntry } from '../lib/entries-store.js';
import { toast } from '../lib/toast.js';

const GATES: readonly [SourceType, string, string, string][] = [
  ['github', 'GitHub repo', 'Repository', 'Each rundown reads commits and open PRs on the default branch, and STATUS.md if the repo has one.'],
  ['netlify', 'Netlify site', 'Site name', 'Each rundown reads the published deploy: its state, when it went live, and the commit.'],
  ['artifact', 'Claude artifact', 'Artifact link', 'Each rundown reads the artifact’s version and when it last changed.'],
  ['claude-project', 'Claude project', 'Project name', 'Each rundown reads Claude Code sessions with this name. Chats in a claude.ai Project still need a check-in or a logged update.'],
];
const PLACEHOLDER: Record<SourceType, string> = { github: 'owner/name', netlify: 'my-site', artifact: 'https://claude.ai/artifact/…', 'claude-project': 'Project name' };

/** Modal shell: heading, close button, form body, footer. Removed from the page on close; focus returns to `back`. */
function shell(id: string, title: string, body: HTMLElement[], note: string, submit: string, onSubmit: (form: HTMLFormElement, err: HTMLElement, dlg: HTMLDialogElement) => Promise<void>, back: string): HTMLDialogElement {
  const err = h('p', { class: 'sdlg-err', id: `${id}-err`, role: 'alert', hidden: true });
  const go = h('button', { class: 'sbtn pri', type: 'submit' }, submit);
  const form = h('form', { class: 'sdlg-f', novalidate: true },
    h('header', {}, h('h2', { id: `${id}-h` }, title),
      h('button', { class: 'ibtn', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, icon('<path d="m3 3 6 6M9 3 3 9"/>', '0 0 12 12'))),
    ...body, err,
    h('footer', {}, h('span', { class: 'sdlg-note' }, note),
      h('div', {}, h('button', { class: 'sbtn', type: 'button', onclick: () => dlg.close() }, 'Cancel'), go)));
  const dlg = h('dialog', { class: 'sdlg', id, 'aria-labelledby': `${id}-h` }, form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    go.disabled = true;
    void onSubmit(form, err, dlg).finally(() => { go.disabled = false; });
  });
  dlg.addEventListener('close', () => {
    dlg.remove();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fk="${CSS.escape(back)}"]`)?.focus());
  });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

const fail = (err: HTMLElement, text: string, field?: HTMLElement): void => {
  err.textContent = text;
  err.hidden = false;
  if (field) { field.setAttribute('aria-invalid', 'true'); field.setAttribute('aria-describedby', `${field.getAttribute('aria-describedby') ?? ''} ${err.id}`.trim()); field.focus(); }
};

const nextRun = (): string => store.state.meta.nextRun ?? 'the next rundown';

/** Add a source to a row: pick a gate, name it, save to `watch/{rowId}`. */
export function openAddSource(p: Project): void {
  const input = h('input', { class: 'inp', id: 'asrc-in', autofocus: true, name: 'ref', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'asrc-hint' });
  const label = h('label', { class: 'sdlg-l', for: 'asrc-in' });
  const hint = h('p', { class: 'sdlg-hint', id: 'asrc-hint' });
  const pick = (type: SourceType): void => {
    const g = GATES.find(([t]) => t === type);
    if (!g) return;
    label.textContent = g[2];
    hint.textContent = g[3];
    input.placeholder = PLACEHOLDER[type];
    input.removeAttribute('aria-invalid');
    input.setAttribute('aria-describedby', 'asrc-hint');
  };
  const seg = h('div', { class: 'seg' }, GATES.map(([type, name], i) => h('label', {},
    h('input', { type: 'radio', name: 'gate', value: type, checked: i === 0, onchange: () => pick(type) }),
    h('span', { class: 'seg-i', html: `<svg viewBox="0 0 24 24" aria-hidden="true">${SOURCE[type]}</svg>` }), name)));
  pick('github');
  shell('asrc', `Add a source · ${p.name}`,
    [h('fieldset', { class: 'sdlg-set' }, h('legend', {}, 'Where the work lives'), seg), h('div', {}, label, input, hint)],
    `First reading on ${nextRun()}.`, 'Add source',
    async (form, err, dlg) => {
      const type = (new FormData(form).get('gate') ?? 'github') as SourceType;
      const ref = parseSourceInput(type, input.value);
      if (typeof ref === 'string') return fail(err, ref, input);
      try {
        await addSource(p, ref);
        dlg.close();
        toast({ tone: 'ok', key: `src:${p.id}`, text: `${SOURCE_LABEL[type]} added to ${p.name}. First reading on ${nextRun()}.` });
      } catch {
        fail(err, 'The board didn’t save that. Try again in a moment.');
      }
    }, `src-add:${p.id}`);
}

/** Log an update by hand: what happened, an optional next step and state, saved to `entries`. */
export function openLogUpdate(p: Project): void {
  const text = h('textarea', { class: 'inp', id: 'log-w', autofocus: true, name: 'text', maxlength: ENTRY_MAX, rows: 3, required: true });
  const next = h('input', { class: 'inp', id: 'log-n', name: 'next', maxlength: 160, autocomplete: 'off' });
  const states: readonly [string, string][] = [['', 'No change'], ['active', 'Active'], ['blocked', 'Blocked'], ['parked', 'Parked']];
  shell('logu', `Log an update · ${p.name}`,
    [h('div', {}, h('label', { class: 'sdlg-l', for: 'log-w' }, 'What happened'), text),
      h('div', {}, h('label', { class: 'sdlg-l', for: 'log-n' }, 'Next step ', h('span', { class: 'sdlg-opt' }, '(optional)')), next),
      h('fieldset', { class: 'sdlg-set' }, h('legend', {}, 'State'),
        h('div', { class: 'sdlg-opts' }, states.map(([v, l], i) => h('label', {}, h('input', { type: 'radio', name: 'state', value: v, checked: i === 0 }), l))))],
    'Shows now. The next rundown saves it to the row.', 'Log update',
    async (form, err, dlg) => {
      const body = text.value.trim();
      if (!body) return fail(err, 'Say what happened.', text);
      const state = String(new FormData(form).get('state') ?? '') as ManualEntry['state'] | '';
      try {
        await logEntry(p, { text: body, nextStep: next.value.trim() || undefined, state: state || undefined });
        dlg.close();
        toast({ tone: 'ok', key: `log:${p.id}`, text: `Update logged for ${p.name}.` });
      } catch {
        fail(err, 'The board didn’t save that. Try again in a moment.');
      }
    }, `src-log:${p.id}`);
}

