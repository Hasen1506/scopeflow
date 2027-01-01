import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {test, expect, type Page} from '@playwright/test';
import AR from '../../messages/ar.json' with {type: 'json'};
import {signInApi} from './session';
import {signsOutOfPlace} from '../support/signs';

// I18N-03: a page in Arabic runs from right to left, on both sides of an agreement. Fictional data only.
const require = createRequire(import.meta.url), say = (k: keyof typeof AR) => AR[k];
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Right to left, no wider than the window, every sign on its number's left, and nothing serious for axe. */
async function good(page: Page, what: string) {
  await expect(page.locator('.skeleton')).toHaveCount(0);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({width, height: 800});
    await page.waitForTimeout(150);
    const seen = await page.evaluate(() => ({dir: getComputedStyle(document.querySelector('main')!).direction, over: document.documentElement.scrollWidth - document.documentElement.clientWidth}));
    expect(seen, `${what} at ${width}`).toEqual({dir: 'rtl', over: 0});
    // A part inside the page can set a direction of its own, and the words in it then run the wrong way.
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => getComputedStyle(e).direction === 'ltr' && [...e.childNodes].some(n => n.nodeType === 3 && /[\u0600-\u06ff]/.test(n.textContent ?? '')) && !e.closest('script,style,[data-user-text]')).map(e => e.textContent!.slice(0, 60))), `${what} at ${width}: words in a part that runs from the left`).toEqual([]);
    expect(await page.evaluate(signsOutOfPlace), `${what} at ${width}: signs`).toEqual([]);
  }
  await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'));
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
  const found = await page.evaluate(async () => {
    const axe = (window as unknown as {axe: {run: (c: Document, o: object) => Promise<{violations: {id: string; impact: string; nodes: {target: string[]}[]}[]}>}}).axe;
    return (await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}, resultTypes: ['violations']})).violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ${v.nodes[0].target.join(' ')}`);
  });
  expect(found, what).toEqual([]);
}

test('an agreement in Arabic is read, agreed, changed and paid from right to left, on both sides', async ({browser, baseURL}) => {
  test.setTimeout(120_000);
  const H = {Origin: baseURL!}, owner = await browser.newContext(), page = await owner.newPage();
  await signInApi(owner.request, baseURL!, {name: 'Noor', email: `ar-${randomUUID()}@example.test`});
  const post = async (path: string, data: object) => { const r = await owner.request.post(path, {headers: H, data}); expect(r.ok(), path + ' ' + await r.text()).toBe(true); return r.json(); };
  const job = (await post('/api/scopes', {title: 'هوية متجر النخيل', client: 'نورة السالم', deliverables: '', items: [{id: 'a', title: 'تصميم الشعار', qty: 2, unit: '', price: 2000, acceptance: 'ملفات SVG'}, {id: 'b', title: 'Landing page (EN).', qty: 1, unit: '', price: 1000, acceptance: ''}], client_inputs: [], exclusions: 'Printing costs.', fee: 3000, currency: 'USD', tax_label: 'VAT', tax_pct: 5, deposit_pct: 30, revisions: 2, due: day(30), notes: '', language: 'ar'})).scope;

  // The client's browser is English and the agreement is Arabic: right to left from the first byte, before any script.
  const firstByte = async (path: string) => /<main[^>]*>/.exec(await (await fetch(`${baseURL}${path}/${job.token}`, {headers: {'Accept-Language': 'en'}})).text())?.[0];
  for (const path of ['/review', '/pay']) expect(await firstByte(path), path).toContain('lang="ar" dir="rtl"');
  const theirs = await (await browser.newContext({locale: 'en-US'})).newPage();
  await theirs.goto('/review/' + job.token);
  await expect(theirs.getByRole('button', {name: say('decide.approve'), exact: true})).toBeVisible();
  // A line in English keeps its own order (the full stop after it, not before), and stands on the right with the rest.
  const line = theirs.locator('.paper').getByText('Printing costs.', {exact: true}).first();
  expect(await line.evaluate(e => { const s = getComputedStyle(e); return [s.unicodeBidi, s.textAlign]; })).toEqual(['plaintext', 'right']);
  await good(theirs, 'the review page');
  await theirs.getByRole('checkbox').check();
  await theirs.getByLabel(say('decide.name')).fill('نورة السالم');
  await theirs.getByRole('button', {name: say('decide.approve'), exact: true}).click();
  await expect(theirs.getByTestId('approval-success')).toContainText(say('status.approved'));

  expect(await firstByte('/review'), 'after the answer').toContain('lang="ar" dir="rtl"');

  await post(`/api/scopes/${job.project_id}/ledger`, {kind: 'change_order', baseline_version: 1, request_id: randomUUID(), payload: {title: 'بطاقة عمل', reason: '', request_quote: '', add_items: [{id: 'c', title: 'بطاقة عمل', qty: 2, unit: '', price: 200, acceptance: ''}], remove_item_ids: [], fee_delta: 400, days_delta: 4, revisions_delta: 1}});
  await theirs.reload();
  await expect(theirs.getByText('بطاقة عمل').first()).toBeVisible();
  await good(theirs, 'the review page with a change');
  await theirs.goto('/pay/' + job.token);
  await expect(theirs.getByTestId('pay-received')).toBeVisible();
  await good(theirs, 'the pay page');

  // The owner's side, in both looks.
  await owner.addInitScript(() => localStorage.setItem('scopeflow:client-lang', 'ar'));
  for (const theme of ['e', 'b']) {
    await owner.request.put('/api/theme', {headers: H, data: {theme, mode: 'light'}});
    for (const path of ['/', `/?project=${job.project_id}`, `/?project=${job.project_id}&tab=changes`, `/?project=${job.project_id}&tab=money`, '/events', '/hub', '/check']) {
      await page.goto(path);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await good(page, `${path} in look ${theme}`);
    }
  }
});
