import {readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {ack} from '../support/local.mjs';

// The plan of an event in the new look, and what clicking through the app as different people turned up (NL-31 on).
// Fictional data only.
const require = createRequire(import.meta.url);
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
async function owner(page: Page, baseURL: string, look: 'a' | 'e' = 'e', lang = 'en') {
  const H = {Origin: baseURL};
  await signInApi(page.request, baseURL, {name: 'Meera', email: `plan-${randomUUID()}@example.test`});
  expect((await page.request.put('/api/theme', {headers: H, data: {theme: look, mode: 'light'}})).ok()).toBe(true);
  await page.addInitScript(l => { localStorage.setItem('scopeflow:client-lang', l); }, lang);
  const post = async (path: string, data: object) => { const r = await page.request.post(path, {headers: H, data}); expect(r.ok(), path + ' ' + await r.text()).toBe(true); return r.json(); };
  const agreed = async (title: string, price: number) => {
    const s = (await post('/api/scopes', {title, client: 'Kavya N', deliverables: '', items: [{id: 'a', title: 'Three posters', qty: 1, unit: '', price, acceptance: ''}], client_inputs: [], exclusions: '', fee: price, currency: 'INR', revisions: 2, due: '', notes: ''})).scope as {project_id: string; token: string};
    await post('/api/review/' + s.token, await ack(baseURL, s.token, {decision: 'approved', signer: 'Kavya N', comment: '', version: 1})); return s;
  };
  const entry = (id: string, kind: string, payload: object) => post(`/api/scopes/${id}/ledger`, {kind, baseline_version: 1, payload});
  return {post, agreed, entry};
}
const main = (page: Page) => page.getByRole('main');
async function start(page: Page, kind: string, title: string, first = '') {
  await main(page).getByRole('button', {name: new RegExp('^' + kind)}).click();
  await page.getByLabel('What do you call it?').fill(title);
  if (first) await page.getByLabel('First day').fill(first);
  await page.getByRole('button', {name: 'Make the plan'}).click();
  await expect(page.getByRole('heading', {level: 1, name: title})).toBeVisible();
}
const row = (page: Page, name: string) => main(page).locator('li').filter({has: page.getByRole('heading', {name, exact: true})});
async function addPerson(page: Page, name: string, price: string, paid = '') {
  await page.getByRole('button', {name: 'Add someone'}).click();
  const f = main(page).locator('form').first();
  await f.getByLabel('Their name or business').fill(name); await f.getByLabel(/^Price for all of it/).fill(price); if (paid) await f.getByLabel(/^Paid so far/).fill(paid);
  await f.getByRole('button', {name: 'Save'}).click();
  await expect(row(page, name)).toBeVisible();
}

test('a wedding is planned in the new look: days, people, undo, and a reload comes back to it', async ({page, baseURL}) => {
  await owner(page, baseURL!);
  await page.goto('/events');
  await start(page, 'Wedding, six events', 'TEST Wedding', day(30));
  await expect(page.getByText('5 days have no date yet')).toBeVisible();
  await expect(row(page, 'Caterer')).toContainText('Not booked yet');
  await addPerson(page, 'TEST Tent House', '1.5 lakh', '50,000');
  await expect(row(page, 'TEST Tent House')).toContainText(/50,000\.00 of .1,?50,000\.00 paid/);
  await row(page, 'Sangeet').getByRole('button', {name: /^Change/}).click();
  await main(page).locator('form').getByRole('button', {name: 'Remove'}).click();
  await expect(row(page, 'Sangeet')).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(row(page, 'Sangeet')).toBeVisible();
  // A price that is not a number is said, not guessed.
  await page.getByRole('button', {name: 'Add someone'}).click();
  const f = main(page).locator('form').first();
  await f.getByLabel('Their name or business').fill('TEST Band'); await f.getByLabel(/^Price for all of it/).fill('12-15');
  await f.getByRole('button', {name: 'Save'}).click();
  await expect(page.getByText('Write it as a number, like 25000.')).toBeVisible();
  await f.getByLabel(/^Price for all of it/).fill('12000'); await f.getByRole('button', {name: 'Save'}).click();
  await expect(row(page, 'TEST Band')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', {level: 1, name: 'TEST Wedding'})).toBeVisible();
  await expect(row(page, 'TEST Band')).toBeVisible();
});

test('a moved day is told to the people paid for it, in one question', async ({page, baseURL}) => {
  await owner(page, baseURL!);
  await page.goto('/events');
  await start(page, 'Something else', 'TEST Birthday', day(20));
  await addPerson(page, 'TEST Kitchen', '60000');
  await row(page, 'The day').getByRole('button', {name: /^Change/}).click();
  const f = main(page).locator('form').first();
  await f.getByLabel('Place', {exact: true}).fill('Lotus Hall'); await f.getByRole('button', {name: 'Save'}).click();
  await expect(page.getByText('The people you pay for it do not know yet.')).toBeVisible();
  await expect(page.getByText(/place not set → Lotus Hall/)).toBeVisible();
});

test('two phones on one plan: neither loses what the other wrote', async ({page, browser, baseURL}) => {
  await owner(page, baseURL!);
  await page.goto('/events');
  await start(page, 'Something else', 'TEST Two phones');
  const second = await browser.newContext({baseURL, storageState: await page.context().storageState()}), b = await second.newPage();
  await b.goto('/events?plan=1'); await expect(b.getByRole('heading', {level: 1, name: 'TEST Two phones'})).toBeVisible();
  await addPerson(page, 'TEST Decor', '20000');
  await addPerson(b, 'TEST Band', '30000');
  await expect(row(b, 'TEST Decor')).toBeVisible();
  await page.reload(); await expect(row(page, 'TEST Band')).toBeVisible(); await expect(row(page, 'TEST Decor')).toBeVisible();
  await second.close();
});

test('a plan made before signing in can be put in the account', async ({page, baseURL}) => {
  await page.addInitScript(() => localStorage.setItem('termslock:theme', 'e'));
  await page.goto('/events');
  await start(page, 'Something else', 'TEST Housewarming');
  await expect(page.getByText(/Kept in this browser only/)).toBeVisible();
  await owner(page, baseURL!);
  await page.goto('/events?plan=1');
  await page.getByRole('button', {name: 'Put it in my account'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'TEST Housewarming'})).toBeVisible();
  const kept = await (await page.request.get('/api/events')).json() as {collections: {title: string}[]};
  expect(kept.collections.map(c => c.title)).toEqual(['TEST Housewarming']);
});

for (const [lang, days, make] of [['hi', 'दिन', 'योजना बनाएँ'], ['ta', 'நாட்கள்', 'திட்டத்தை உருவாக்கு']] as const) test(`the plan page is in ${lang}, fits a phone and passes axe, light and dark`, async ({page, baseURL}) => {
  const o = await owner(page, baseURL!, 'e', lang), id = randomUUID().slice(0, 8);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/events'); await expect(page.getByRole('button', {name: make})).toHaveCount(0);
  await o.post('/api/events', {id: 'ev' + id, kind: 'custom', title: '६०', currency: 'KES', startDate: day(20), subEvents: [{id: 'd' + id, title: days, eventDate: day(20), sortOrder: 0}], vendors: [{id: 'v' + id, category: 'catering', vendorName: days, agreedFee: 60000, advancePaid: 20000, projectId: null, paymentDueDate: day(19)}]});
  for (const mode of ['light', 'dark']) {
    expect((await page.request.put('/api/theme', {headers: {Origin: baseURL!}, data: {theme: 'e', mode}})).ok()).toBe(true);
    await page.goto('/events?plan=1'); await expect(page.locator('html')).toHaveAttribute('data-mode', mode); await expect(main(page).getByRole('heading', {level: 1})).toBeVisible();
    for (const b of [0, 1]) await main(page).locator('li h3 ~ *, li').getByRole('button').nth(b).focus();
    const words = (await main(page).innerText()).replace(/KES|KSh|Ksh|CSV|WhatsApp|UPI/g, '').match(/[A-Za-z]{4,}/g);
    expect(words, 'no English left on it').toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); // not as a script of the page: its policy refuses those
    expect(await page.evaluate(async () => (await (window as unknown as {axe: {run: (o: object) => Promise<{violations: {id: string; nodes: {html: string}[]}[]}>}}).axe.run({runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']})).violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 160)))).toEqual([]);
  }
});

test('the old look keeps its own event page', async ({page, baseURL}) => {
  await owner(page, baseURL!, 'a');
  await page.goto('/events?plan=1');
  await expect(page.locator('.events-shell')).toBeVisible();
});

test('NL-31: New is pressed before the app has loaded, and still opens', async ({page, baseURL}) => {
  await owner(page, baseURL!);
  await page.route('**/api/scopes', async r => { await new Promise(done => setTimeout(done, 1200)); await r.continue(); });
  await page.goto('/', {waitUntil: 'commit'});
  await page.getByRole('link', {name: 'New agreement'}).or(page.getByRole('button', {name: 'New agreement'})).first().click();
  await expect(page.getByRole('radio', {name: 'I am paying'})).toBeVisible();
  await page.waitForTimeout(1800);
  await expect(page.getByRole('radio', {name: 'I am paying'})).toBeVisible();
  await expect(page).toHaveURL('/?new=1');
});

test('NL-38: paid in full with nothing handed over is still running; handed over, it is finished', async ({page, baseURL}) => {
  const o = await owner(page, baseURL!), s = await o.agreed('TEST Posters', 30000);
  await o.entry(s.project_id, 'payment_received', {amount: 30000, method: 'upi', received: day(0), reference: '412356789012'});
  await page.goto('/');
  await expect(main(page).getByRole('button', {name: 'TEST Posters'})).toBeVisible();
  await o.entry(s.project_id, 'delivery', {delivered: day(0), note: 'All three'});
  await page.reload();
  await expect(page.getByText('1 finished')).toBeVisible();
  await expect(main(page).getByRole('button', {name: 'TEST Posters'})).toHaveCount(0);
});

test('NL-40, NL-41: a refusal and a payment that did not arrive are said to the other side', async ({page, browser, baseURL}) => {
  const o = await owner(page, baseURL!), s = await o.agreed('TEST Posters', 30000);
  await o.entry(s.project_id, 'change_order', {title: 'Rush the job', reason: '', request_quote: '', add_items: [], remove_item_ids: [], fee_delta: 5000, days_delta: 0, revisions_delta: 0});
  const them = await browser.newContext({baseURL}), c = await them.newPage();
  await c.goto('/review/' + s.token);
  const card = c.locator('.change-order').first();
  await card.getByRole('button', {name: 'Decline'}).click(); await card.getByLabel(/What is the reason/).fill('We can wait');
  await card.getByRole('button', {name: 'Send my no'}).click();
  await expect.poll(async () => ((await (await page.request.get(`/api/scopes/${s.project_id}/ledger`)).json()) as {entries: {kind: string}[]}).entries.some(e => e.kind === 'settle')).toBe(true);
  await page.goto(`/?project=${s.project_id}&tab=changes`);
  await expect(page.getByTestId('refused-cos')).toContainText('Kavya N said no: “We can wait”');
  await page.getByRole('button', {name: 'Change and send again'}).click();
  await expect(page.getByRole('form', {name: 'New change order'})).toBeVisible();
  // The money: "not arrived" is said on their page, and the same reference can be sent again.
  await o.post('/api/payment-accounts', {kind: 'upi', vpa: 'asha.design@okhdfcbank', payee_name: 'Asha R'});
  const claim = async () => { const r = await c.request.post(`/api/review/${s.token}/payment-claim`, {headers: {Origin: baseURL!}, data: {purpose: 'balance', amount_minor: 3000000, method: 'upi', utr: '412356789012'}}); expect(r.status()).toBe(201); return ((await r.json()) as {claim: {id: string}}).claim.id; };
  await o.post('/api/payments/claims/' + await claim(), {action: 'reject'});
  await c.goto('/pay/' + s.token);
  await expect(c.getByTestId('claim-not-found')).toContainText('could not find ₹30,000.00');
  await claim(); await c.reload();
  await expect(c.getByTestId('claim-pending')).toBeVisible(); await expect(c.getByTestId('claim-not-found')).toHaveCount(0);
  await them.close();
});
