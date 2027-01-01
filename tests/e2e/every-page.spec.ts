import {readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

// Every page, as a visitor, as an owner with real projects and as a client: nothing is wider than a
// 320 px phone, axe finds no serious or critical problem, and the page throws no error.
const require = createRequire(import.meta.url);
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const scope = (extra: object = {}) => ({title: 'TEST Packaging refresh', client: 'TEST Kaveri Foods', deliverables: '', items: [{id: 'a', title: 'Label design', qty: 1, unit: '', price: 30000, acceptance: ''}, {id: 'b', title: 'Print files', qty: 1, unit: '', price: 10000, acceptance: ''}], client_inputs: [], exclusions: 'Printing costs', fee: 40000, currency: 'INR', revisions: 2, due: day(30), notes: '', ...extra});

async function look(page: Page, path: string, problems: string[]) {
  const errors: string[] = [], onError = (e: Error) => errors.push(e.message.split('\n')[0]);
  page.on('pageerror', onError);
  await page.setViewportSize({width: 1280, height: 800});
  await page.goto(path, {waitUntil: 'load'});
  await page.locator('main').first().waitFor();
  await expect(page.locator('.skeleton')).toHaveCount(0, {timeout: 15_000});
  await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); // not as a script of the page: its policy refuses those
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({width, height: 800});
    await page.waitForTimeout(250);
    const wide = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= w) return '';
      return [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1; }).slice(-3).map(e => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`).join(' > ') || 'yes';
    });
    if (wide) problems.push(`${path} at ${width}px is too wide: ${wide}`);
    if (width === 320) continue;
    // Measure the finished page: during a fade-in every text colour is a blend, and a slow machine can start one late.
    await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
    const found = await page.evaluate(async () => {
      const axe = (window as unknown as {axe: {run: (c: Document, o: object) => Promise<{violations: {id: string; impact: string; nodes: {target: string[]; failureSummary: string}[]}[]}>}}).axe;
      const r = await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}, resultTypes: ['violations']});
      return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ×${v.nodes.length} (${v.nodes[0].target.join(' ')}: ${v.nodes[0].failureSummary})`);
    });
    for (const f of found) problems.push(`${path} at ${width}px: ${f}`);
  }
  for (const e of errors) problems.push(`${path} threw: ${e}`);
  page.off('pageerror', onError);
}

test('every public page fits a small phone and passes axe', async ({page}) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  for (const path of ['/', '/hub', '/templates', '/check', '/vault', '/verify', '/plans', '/plans?currency=USD', '/connect', '/about', '/contact', '/support', '/privacy', '/terms', '/refund', '/msme-interest', '/reviewer-guide', '/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/review/' + 'ab'.repeat(32), '/no-such-page']) await look(page, path, problems);
  expect(problems).toEqual([]);
});

// Plain and Ledger change type, density and layout, not only colour, so they are looked at as pages too.
test('the main pages fit a small phone and pass axe in the Plain and Ledger looks, signed in and out', async ({browser, baseURL}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext(), H = {Origin: baseURL!}, problems: string[] = [];
  await signInApi(context.request, baseURL!, {name: 'TEST Looks', email: `looks-${Date.now()}@example.test`});
  const v = (await (await context.request.post('/api/scopes', {headers: H, data: scope()})).json()).scope;
  for (const [theme, mode] of [['c', 'light'], ['d', 'dark']]) {
    expect((await context.request.put('/api/theme', {headers: H, data: {theme, mode}})).status()).toBe(200);
    const page = await context.newPage(), guest = await (await browser.newContext()).newPage();
    await guest.addInitScript(([t, m]) => { localStorage.setItem('termslock:theme', t); localStorage.setItem('termslock:mode', m); }, [theme, mode]);
    for (const path of ['/', `/?project=${v.project_id}`, '/hub', '/account']) { await look(page, path, problems); await expect(page.locator('html')).toHaveAttribute('data-theme', theme); }
    for (const path of ['/', '/hub', '/check', '/plans', '/templates', '/auth/sign-in']) await look(guest, path, problems);
    await guest.context().close(); await page.close();
  }
  expect(problems).toEqual([]);
  await context.close();
});

test('every owner page and the client’s page, with real projects, fit a small phone and pass axe', async ({browser, baseURL}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext(), rq = context.request, H = {Origin: baseURL!};
  await signInApi(rq, baseURL!, {name: 'TEST Every Page', email: `every-${Date.now()}@example.test`});
  const send = async (path: string, data: object, method = 'POST') => { const r = await rq.fetch(path, {method, headers: H, data}); expect(r.ok(), `${path}: ${await r.text()}`).toBe(true); return r.json(); };
  const {profile} = await (await rq.get('/api/profile')).json();
  await send('/api/profile', {...profile, business_name: 'TEST Every Page Studio', payment_details: 'NEFT: 000111222, IFSC TEST0001'}, 'PUT');
  const agreed = async (extra: object = {}) => {
    const v = (await send('/api/scopes', scope(extra))).scope;
    const shown = (await (await rq.get('/api/review/' + v.token)).json()).scope;
    await send('/api/review/' + v.token, {decision: 'approved', signer: 'TEST Client', comment: '', version: 1, acknowledged: true, content_sha256: sha(JSON.stringify(shown.content))});
    return v;
  };
  const v = await agreed({deposit_pct: 25, tax_label: 'GST', tax_pct: 18}), ledger = `/api/scopes/${v.project_id}/ledger`;
  await send(ledger, {kind: 'delivery', baseline_version: 1, payload: {delivered: day(0), note: 'All six label sizes'}});
  await send(ledger, {kind: 'change_order', baseline_version: 1, payload: {title: 'Extra size', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 5000, days_delta: 1, revisions_delta: 0}});
  await send(`/api/scopes/${v.project_id}/invoices`, {amount: 10000});
  await send(`/api/review/${v.token}/payment-claim`, {purpose: 'deposit', amount_minor: 1180000, method: 'upi', utr: '412356789012', payer_name: 'TEST Client'});
  const waiting = (await send('/api/scopes', scope({title: 'TEST Shop website'}))).scope;
  const problems: string[] = [], page = await context.newPage();
  for (const path of ['/', `/?project=${v.project_id}`, `/?project=${waiting.project_id}`, '/?view=landing', '/account', '/account/features', '/payments', '/onboarding', '/connect', '/events', '/hub', '/vault', '/templates', '/plans', `/share?project=${v.project_id}`]) await look(page, path, problems);
  const client = await (await browser.newContext()).newPage();
  for (const path of ['/review/' + v.token, `/review/${v.token}?lang=ta`, '/review/' + waiting.token, '/pay/' + v.token]) await look(client, path, problems);
  expect(problems).toEqual([]);
  await client.context().close(); await context.close();
});

test('the header stays on one line at every width, signed in, in every language', async ({browser, baseURL}) => {
  const context = await browser.newContext({storageState: OLD_LOOK});
  await signInApi(context.request, baseURL!, {name: 'TEST Header', email: `header-${Date.now()}@example.test`});
  const page = await context.newPage();
  await page.goto('/account');
  await page.getByRole('button', {name: 'Sign out'}).waitFor({state: 'attached'});
  for (const lang of ['EN', 'தமிழ்', 'हिन्दी']) {
    await page.setViewportSize({width: 1440, height: 800});
    await page.locator('.topbar').getByRole('button', {name: lang}).last().click();
    for (const width of [1440, 1366, 1280, 1279, 1024, 900, 768, 390]) {
      await page.setViewportSize({width, height: 800});
      await expect.poll(() => page.evaluate(() => {
        const bar = document.querySelector('.topbar')!.getBoundingClientRect(), shown = [...document.querySelectorAll('.topbar a,.topbar button')].map(e => e.getBoundingClientRect()).filter(r => r.width);
        return shown.every(r => r.top >= bar.top && r.bottom <= bar.bottom && r.right <= innerWidth && Math.abs((r.top + r.bottom) / 2 - (bar.top + bar.bottom) / 2) < 8);
      }), {message: `${lang} at ${width}px`}).toBe(true);
    }
  }
  await context.close();
});

test('the client sees what waits for them first, in their language; the owner sees the reported payment first', async ({browser, baseURL}) => {
  const context = await browser.newContext({storageState: OLD_LOOK}), rq = context.request, H = {Origin: baseURL!};
  await signInApi(rq, baseURL!, {name: 'TEST Next Step', email: `next-${Date.now()}@example.test`});
  const send = async (path: string, data: object) => { const r = await rq.post(path, {headers: H, data}); expect(r.ok(), `${path}: ${await r.text()}`).toBe(true); return r.json(); };
  const v = (await send('/api/scopes', scope({title: 'TEST Older and quiet'}))).scope;
  const shown = (await (await rq.get('/api/review/' + v.token)).json()).scope;
  await send('/api/review/' + v.token, {decision: 'approved', signer: 'TEST Client', comment: '', version: 1, acknowledged: true, content_sha256: sha(JSON.stringify(shown.content))});
  const ledger = `/api/scopes/${v.project_id}/ledger`;
  const co = await send(ledger, {kind: 'change_order', baseline_version: 1, payload: {title: 'Extra size', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 5000, days_delta: 0, revisions_delta: 0}});
  await send(ledger, {kind: 'delivery', baseline_version: 1, payload: {delivered: day(0), note: ''}});
  const page = await (await browser.newContext()).newPage();
  await page.goto('/review/' + v.token);
  const next = page.getByTestId('next-step').getByRole('link');
  await expect(next.first()).toHaveText(`Answer change order CO-${co.seq}: Extra size`);
  await expect(next.nth(1)).toHaveText(/^Check the delivery of /);
  // The decision and the next step come before the sheet that was already approved.
  expect(await page.evaluate(() => !!(document.querySelector('[data-testid="approval-success"]')!.compareDocumentPosition(document.querySelector('.paper')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  // No payment details are set: the page says so, and a payment made another way can still be reported.
  const block = page.getByTestId('pay-block');
  await expect(block.getByTestId('pay-details-later')).toContainText('has not added payment details here');
  await page.goto(`/review/${v.token}?lang=hi`);
  await expect(block.getByRole('heading')).toContainText('भुगतान');
  await expect(block.getByText(/Already paid|Reference|Received/)).toHaveCount(0);
  await page.goto(`/pay/${v.token}?lang=hi`);
  await expect(block.getByRole('heading')).toContainText('भुगतान');
  await expect(page.getByRole('banner').getByRole('link', {name: /Templates|Sign in|Events/})).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/See the agreement/)).toHaveCount(0);
  await page.goto(`/review/${v.token}?lang=hi`);
  await block.locator('input[name=utr]').fill('412356789012');
  await block.getByTestId('claim-submit').click();
  await expect(block.getByTestId('claim-pending')).toBeVisible();
  await send('/api/scopes', scope({title: 'TEST Newer, waiting'}));
  const owner = await context.newPage();
  await owner.goto('/');
  const waiting = owner.getByRole('list', {name: 'Needs you'}).locator('.project-row').first();
  await expect(waiting).toContainText('TEST Older and quiet');
  await expect(waiting).toContainText('TEST Kaveri Foods says they paid ₹40,000.00');
  await expect(owner.locator('.project-row').first()).toContainText('TEST Older and quiet');
  await waiting.getByRole('link', {name: 'Check and confirm'}).click();
  await expect(owner.getByTestId('claim').filter({hasText: 'TEST Older and quiet'})).toContainText('412356789012');
  await page.context().close(); await context.close();
});
