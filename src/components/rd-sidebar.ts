import type { Project, RailFilter } from '../types.js';
import { StoreElement } from './base.js';
import { store } from '../store.js';
import { prefs } from '../lib/prefs.js';
import { ICON } from '../lib/icons.js';
import { h, icon, setAttr, setText } from '../lib/dom.js';
import { needsYou } from '../domain/projects.js';
import { initials } from '../lib/config.js';
import { decisionCount, waits } from '../domain/signals.js';
import { watchedIds } from '../domain/sources.js';
import { BOARD_VERSION } from '../version.js';

type NavKey = Extract<RailFilter, keyof typeof ICON>;
export const VIEWS: readonly [NavKey, string][] = [['all', 'Home'], ['needs', 'Needs you'], ['decisions', 'Decisions'], ['waiting', 'Waiting on'], ['blocked', 'Blocked'], ['stale', 'Stale'], ['parked', 'Parked'], ['watching', 'Watching']];
const AREAS: readonly [NavKey, string][] = [['work', 'Work'], ['client', 'Client'], ['personal', 'Personal']];

const BADGE: Partial<Record<NavKey, (ps: readonly Project[]) => number>> = {
  needs: (ps) => ps.filter(needsYou).length,
  decisions: decisionCount,
  waiting: (ps) => ps.filter((p) => waits(p).length > 0).length,
  blocked: (ps) => ps.filter((p) => p.state === 'blocked').length,
  watching: (ps) => { const ids = watchedIds(store.state.watch); return ps.filter((p) => ids.has(p.id)).length; },
};

interface NavRefs { btn: HTMLButtonElement; badge: HTMLSpanElement; label: string }

/** Left rail: view + area filters, slim (icon-only) mode, account footer. */
export class RdSidebar extends StoreElement {
  #items = new Map<NavKey, NavRefs>();

  protected setup(): void {
    const build = ([key, label]: readonly [NavKey, string]): HTMLButtonElement => {
      const badge = h('span', { class: 'badge num', hidden: true });
      const btn = h('button', { class: 'navb', type: 'button', 'data-fk': `nav:${key}`, 'data-tip': label, 'aria-pressed': 'false', onclick: () => store.set({ filter: key }) },
        icon(ICON[key]), h('span', { class: 'lbl' }, label), badge);
      this.#items.set(key, { btn, badge, label });
      return btn;
    };
    this.ref('nav').replaceChildren(...VIEWS.map(build));
    this.ref('areas').replaceChildren(...AREAS.map(build));
    setText(this.ref('ver'), `v${BOARD_VERSION}`);

    this.watch(['projects', 'filter', 'day', 'watch'], (_c, s) => {
      for (const [key, { btn, badge, label }] of this.#items) {
        setAttr(btn, 'aria-pressed', String(s.filter === key));
        const test = BADGE[key];
        const n = test ? test(s.projects) : 0;
        badge.hidden = !n;
        setText(badge, String(n));
        setAttr(btn, 'data-tip', n ? `${label} (${n})` : label);
      }
      const current = this.#items.get(s.filter as NavKey);
      if (current) requestAnimationFrame(() => revealTab(current.btn));
    });
    this.watch(['meta', 'config'], (_c, s) => setText(this.ref('run'), s.meta.nextRun ? `Next run ${s.meta.nextRun}` : s.config.schedule ?? 'No schedule yet'));
    this.watch(['config'], (_c, s) => {
      const owner = s.config.owner ?? 'Rundown';
      setText(this.ref('owner'), owner);
      setText(this.ref('initials'), initials(owner));
    });

    this.#setupAreas();
    this.#setupSlim();
  }

  #setupAreas(): void {
    const sec = this.ref<HTMLButtonElement>('sec');
    const apply = (open: boolean): void => {
      sec.setAttribute('aria-expanded', String(open));
      this.closest('.shell')?.classList.toggle('hide-areas', !open);
    };
    apply(prefs.get('areasOpen'));
    sec.addEventListener('click', () => {
      const open = sec.getAttribute('aria-expanded') !== 'true';
      prefs.set('areasOpen', open);
      apply(open);
    });
  }

  #setupSlim(): void {
    const btn = this.ref<HTMLButtonElement>('slim');
    const shell = this.closest('.shell');
    const apply = (on: boolean): void => {
      shell?.classList.toggle('slim', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Expand sidebar' : 'Collapse sidebar');
    };
    apply(prefs.get('slim'));
    btn.addEventListener('click', () => {
      const on = !shell?.classList.contains('slim');
      prefs.set('slim', on);
      apply(on);
    });
  }
}

/** Phones: the view tabs scroll sideways; keep the active one centered in view (no page scroll). */
function revealTab(btn: HTMLElement): void {
  const nav = btn.parentElement;
  if (!nav || nav.scrollWidth <= nav.clientWidth) return;
  const n = nav.getBoundingClientRect(), b = btn.getBoundingClientRect();
  const behavior: ScrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  nav.scrollTo({ left: nav.scrollLeft + b.left - n.left - (n.width - b.width) / 2, behavior });
}

customElements.define('rd-sidebar', RdSidebar);
