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

// 6. Add source: gate picker, validation, saved to `watch/{rowId}`, duplicates ignored, focus returns.
{
  const { p, errors } = await page({ rows, meta: META });
  await p.click('[data-fk="row:c"]');
  await p.click('[data-fk="src-add:c"]');
  check('add source opens a modal dialog', await p.evaluate(() => document.querySelector('#asrc')?.matches(':modal')));
  check('repo field has focus', await p.evaluate(() => document.activeElement?.id) === 'asrc-in');
  await p.fill('#asrc-in', 'not a repo');
  await p.click('#asrc button[type=submit]');
  check('bad repo shows an inline error', /owner\/name/.test(await p.textContent('#asrc-err')) && await p.getAttribute('#asrc-in', 'aria-invalid') === 'true');
  await p.fill('#asrc-in', 'https://github.com/ericthayer/token-map');
  await p.click('#asrc button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#asrc'));
  const w = (await p.evaluate(() => window.__watch())).c;
  check('repo URL saved as owner/name and row watched', JSON.stringify(w?.sources) === '[{"type":"github","repo":"ericthayer/token-map"}]' && w?.projectId === 'c', JSON.stringify(w));
  check('focus returns to Add source', await p.evaluate(() => document.activeElement?.dataset?.fk) === 'src-add:c');
  await p.click('[data-fk="src-add:c"]');
  await p.check('#asrc input[value=netlify]');
  check('label follows the gate', (await p.textContent('label[for=asrc-in]')) === 'Site name');
  await p.fill('#asrc-in', 'token-map');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => (window.__watch().c?.sources ?? []).length === 2);
  await p.click('[data-fk="src-add:c"]');
  await p.fill('#asrc-in', 'ericthayer/token-map');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => !document.querySelector('#asrc'));
  check('duplicate source not added twice', (await p.evaluate(() => window.__watch().c.sources.length)) === 2);
  await p.click('[data-fk="src-add:c"]');
  await p.check('#asrc input[value=artifact]');
  await p.fill('#asrc-in', 'https://example.com/x');
  await p.click('#asrc button[type=submit]');
  check('artifact must be a claude.ai link', /claude\.ai link/.test(await p.textContent('#asrc-err')));
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('#asrc'), null, { timeout: 2000 }).catch(() => {});
  check('Esc closes the dialog', await p.evaluate(() => !document.querySelector('#asrc')));
  check('no page errors (add source)', errors.length === 0, errors.join(' | '));
}

// 7. Log update: required text, saved to `entries`, shown in Sources until the rundown writes the row.
{
  const { p } = await page({ rows: rows.map((r) => (r.id === 'b' ? { ...r, updatedAt: '2026-01-01T00:00:00Z' } : r)), meta: META });
  await p.click('[data-fk="row:b"]');
  await p.click('[data-fk="src-log:b"]');
  await p.click('#logu button[type=submit]');
  check('empty update refused', /Say what happened/.test(await p.textContent('#logu-err')));
  await p.fill('#log-w', 'Client approved streaming on a call.');
  await p.fill('#log-n', 'Wire the function to the chat UI');
  await p.check('#logu input[value=blocked]');
  await p.click('#logu button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#logu'));
  const e = Object.values(await p.evaluate(() => window.__entries()))[0];
  check('entry saved with text, next step and state', e?.projectId === 'b' && e?.text === 'Client approved streaming on a call.' && e?.nextStep === 'Wire the function to the chat UI' && e?.state === 'blocked' && Boolean(e?.at), JSON.stringify(e));
  const first = await p.textContent('.src .srcl:first-child');
  check('logged update shows first in Sources', /Logged by you.*Client approved streaming.*Next: Wire the function.*State: blocked/.test(first ?? ''), first);
  check('focus returns to Log update', await p.evaluate(() => document.activeElement?.dataset?.fk) === 'src-log:b');
  await p.evaluate((r) => window.__push(r.map((x) => (x.id === 'b' ? { ...x, updatedAt: new Date(Date.now() + 60000).toISOString() } : x))), rows);
  await p.waitForFunction(() => !/Logged by you/.test(document.querySelector('.src')?.textContent ?? ''));
  check('entry drops out once the rundown writes the row', true);
  await p.click('[data-fk="src-log:b"]');
  await p.screenshot({ path: join(OUT, 'log-update.png') });
}

// 8. Phone: dialogs go full screen.
{
  const { p } = await page({ rows, meta: META, scheme: 'dark', viewport: { width: 390, height: 844 }, touch: true });
  await p.click('[data-fk="row:b"]');
  await p.click('[data-fk="src-add:b"]');
  const box = await p.$eval('#asrc', (d) => { const r = d.getBoundingClientRect(); return [r.width, r.height]; });
  check('phone: add source fills the screen', box[0] >= 389 && box[1] >= 843, String(box));
  await p.screenshot({ path: join(OUT, 'add-source-phone-dark.png') });
}

process.exitCode = await finish();
