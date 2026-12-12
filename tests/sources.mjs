// Sources + watch list: readings on the next-step card, unsafe data dropped, Watch toggle, Watching view,
// empty watch list, a watch doc from the db, failure rollback, phone layout. Run: npm test
import { join } from 'node:path';
import { page, check, finish, OUT, ROWS } from './harness.mjs';

const at = new Date().toISOString();
const SOURCES = [
  { type: 'github', label: 'ericthayer/portfolio-agent', state: 'ok', summary: '3 commits · PR #12 open: Stream tokens', url: 'https://github.com/ericthayer/portfolio-agent/pull/12', activityAt: at.slice(0, 10), checkedAt: at },
  { type: 'netlify', label: 'portfolio-agent', state: 'warn', summary: 'Latest deploy failed on main', url: 'javascript:alert(1)', checkedAt: at },
  { type: 'artifact', label: 'Chat agent spec', state: 'error', summary: 'Artifact not found', checkedAt: at },
  { type: 'nope', label: 'Unknown gate', state: 'ok', summary: 'dropped' },
  'not an object',
  { type: 'claude-project', label: '', summary: '' },
];
const rows = ROWS.map((r) => (r.id === 'b' ? { ...r, sources: SOURCES } : r));
const META = { nextRun: 'Mon 3:16am' };

// 1. Readings render; unknown types, empty entries and non-https links are dropped.
{
  const { p, errors } = await page({ rows, meta: META });
  await p.click('[data-fk="row:b"]');
  const lines = await p.$$eval('.src .srcl', (els) => els.map((e) => e.textContent));
  check('three valid readings render', lines.length === 3, String(lines.length));
  check('reading shows gate, ref and summary', /GitHub ericthayer\/portfolio-agent3 commits/.test(lines[0] ?? ''), lines[0]);
  check('https link kept', await p.$eval('.src .srcl:nth-child(1) a', (a) => a.href.startsWith('https://github.com/')));
  check('javascript: link dropped', (await p.$$('.src .srcl:nth-child(2) a')).length === 0);
  const dots = await p.$$eval('.src .src-dot', (els) => els.map((e) => e.getAttribute('aria-label')));
  check('state dots are labelled', dots.join('|') === "Up to date|Needs a look|Couldn't read", dots.join('|'));
  check('error reading says Failed', (lines[2] ?? '').endsWith('Failed'), lines[2]);
  check('header shows checked + next run', /Checked today · next Mon 3:16am/.test(await p.textContent('.src h4 small')));
  check('no eye on an unwatched row', await p.$eval('[data-fk="row:b"] .watch', (e) => e.hidden));
  await p.screenshot({ path: join(OUT, 'sources-wide.png') });
  check('no page errors', errors.length === 0, errors.join(' | '));
}

// 2. Watch toggle writes `watch/{id}`, shows the eye, counts in the rail, and the Watching view lists it.
{
  const { p } = await page({ rows, meta: META });
  await p.click('[data-fk="row:c"]');
  check('empty copy on a row with no readings', /No readings yet/.test(await p.textContent('.src-empty')));
  await p.focus('[data-fk="watch:c"]');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('[data-fk="watch:c"]')?.getAttribute('aria-pressed') === 'true');
  const doc = (await p.evaluate(() => window.__watch())).c;
  check('watch doc written with the row id', doc?.projectId === 'c' && doc?.name === 'Token Map' && Array.isArray(doc?.sources) && Boolean(doc?.addedAt), JSON.stringify(doc));
  check('focus stays on the Watch button', await p.evaluate(() => document.activeElement?.dataset?.fk) === 'watch:c');
  check('eye shows on the row', await p.$eval('[data-fk="row:c"] .watch', (e) => !e.hidden));
  check('toast confirms', /Watching Token Map/.test(await p.textContent('.toast')));
  check('rail badge counts it', (await p.textContent('[data-fk="nav:watching"] .badge')) === '1');
  await p.click('[data-fk="nav:watching"]');
  check('Watching view lists only watched rows', (await p.locator('rd-project-list .plist > li').count()) === 1);
  await p.click('[data-fk="watch:c"]');
  await p.waitForFunction(() => !window.__watch().c);
  check('unwatch deletes the doc', true);
  check('empty watch list explains itself', /Nothing on the watch list/.test(await p.textContent('rd-project-list')));
  await p.click('rd-project-list .estate button');
  check('Show all projects returns to Home', await p.evaluate(() => document.querySelector('[data-fk="nav:all"]').getAttribute('aria-pressed')) === 'true');
}

// 3. A watch doc already on the board shows on load; a bad one is ignored.
{
  const seed = () => localStorage.setItem('__watch', JSON.stringify({
    a: { projectId: 'a', name: 'Agrikit plugin', sources: [{ type: 'github', repo: 'ericthayer/agrikit' }, { type: 'github', repo: 'bad repo' }], addedAt: '2026-12-01T00:00:00Z' },
    junk: 'nope',
  }));
  const { p } = await page({ rows, meta: META, init: seed });
  await p.waitForFunction(() => !document.querySelector('[data-fk="row:a"] .watch')?.hidden);
  check('watched row from the db shows the eye', true);
  check('bad watch doc ignored in the count', (await p.textContent('[data-fk="nav:watching"] .badge')) === '1');
}

// 4. A refused write puts the list back and says so.
{
  const refuse = () => { const use = window.claude.use; window.claude.use = async (n) => { const d = await use(n); if (n !== 'db') return d; const col = d.collection; d.collection = (name) => (name === 'watch' ? { ...col(name), doc: () => ({ set: async () => { throw new Error('denied'); }, delete: async () => {} }) } : col(name)); return d; }; };
  const { p } = await page({ rows, meta: META, init: refuse });
  await p.click('[data-fk="row:c"]');
  await p.click('[data-fk="watch:c"]');
  await p.waitForSelector('.toast');
  check('refused watch shows an error toast', /Couldn't add Token Map/.test(await p.textContent('.toast')));
  check('refused watch leaves the row unwatched', await p.$eval('[data-fk="watch:c"]', (b) => b.getAttribute('aria-pressed')) === 'false');
}

// 5. Phone: the section fits without sideways scroll.
{
  const { p } = await page({ rows, meta: META, scheme: 'dark', viewport: { width: 390, height: 844 }, touch: true });
  await p.click('[data-fk="row:b"]');
  await p.$eval('.src', (e) => e.scrollIntoView({ block: 'center' }));
  check('phone: no horizontal overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const w = await p.$eval('[data-fk="watch:b"]', (b) => { const r = getComputedStyle(b, '::before'); return [parseFloat(r.width), parseFloat(r.height)]; });
  check('phone: Watch hit area ≥ 44px', w[0] >= 44 && w[1] >= 44, String(w));
  await p.screenshot({ path: join(OUT, 'sources-phone-dark.png') });
}

process.exitCode = await finish();
