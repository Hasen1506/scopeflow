import {readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {ack} from '../support/local.mjs';

// The person who pays, in the new look: words to worry about, one question to every vendor, what was paid ahead,
// photos of the first and the last day, and letters for money that does not come back. Fictional data only.
const require = createRequire(import.meta.url);
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const LANDLORD = 'Rent 28,000 and deposit 1,50,000. One month rent is cut for painting when you leave. Full deposit is lost if you leave before 6 months. Refund in 60 days if I am satisfied.';

async function payer(page: Page, baseURL: string, look: 'a' | 'e' = 'e') {
  const H = {Origin: baseURL};
  await signInApi(page.request, baseURL, {name: 'Meera', email: `payer-${randomUUID()}@example.test`});
  expect((await page.request.put('/api/theme', {headers: H, data: {theme: look, mode: 'light'}})).ok()).toBe(true);
  const post = async (path: string, data: object) => { const r = await page.request.post(path, {headers: H, data}); expect(r.ok(), path + ' ' + await r.text()).toBe(true); return r.json(); };
  const pending = async (title: string, client: string, price: number, extra: object = {}) => (await post('/api/scopes', {title, client, deliverables: '', items: [{id: 'a', title: 'All of it', qty: 1, unit: '', price, acceptance: ''}], client_inputs: [], exclusions: '', fee: price, currency: 'INR', revisions: 1, due: day(30), notes: '', payer: 'sender', ...extra})).scope as {project_id: string; token: string};
  const agreed = async (...a: Parameters<typeof pending>) => { const s = await pending(...a); await post('/api/review/' + s.token, await ack(baseURL, s.token, {decision: 'approved', signer: 'Farida S', comment: '', version: 1})); return s; };
  const paid = (id: string, amount: number) => post(`/api/scopes/${id}/ledger`, {kind: 'payment_received', baseline_version: 1, payload: {amount, method: 'upi', received: day(0), reference: '4' + String(Date.now()).slice(-9) + amount % 97, note: ''}});
  return {post, pending, agreed, paid};
}
const vendor = (id: string, category: string, vendorName: string, agreedFee: number, advancePaid: number, projectId: string | null, paymentDueDate = '') => ({id, category, vendorName, agreedFee, advancePaid, projectId, paymentDueDate});

test('a landlord’s message is checked: the risky lines, a polite message, then an agreement with those points in it', async ({page, baseURL}) => {
  await payer(page, baseURL!);
  await page.goto('/check');
  await page.getByLabel('What they wrote').fill(LANDLORD);
  await page.getByRole('button', {name: 'Check it'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Ask for 4 things before you pay'})).toBeVisible();
  await expect(page.locator('mark')).toHaveText([/One month rent is cut for painting/, /Full deposit is lost/, /if I am satisfied/]);
  await page.getByRole('checkbox', {name: /If I cancel/}).uncheck();
  await page.getByLabel(/Their name/).fill('Mr Iyer');
  const message = page.getByLabel('Your message');
  await expect(message).toHaveValue(/Mr Iyer[\s\S]*1\. Only real damage[\s\S]*3\. We both keep/);
  await expect(message).not.toHaveValue(/If I cancel/);
  await message.fill('My own words');
  await expect(page.getByRole('link', {name: 'Open WhatsApp'})).toHaveAttribute('href', /My%20own%20words|My\+own\+words/);

  await page.getByRole('button', {name: 'Write it as an agreement'}).click();
  // Their page, already filled in: the name, and what was asked for as a line of its own.
  await expect(page.getByRole('heading', {level: 1, name: 'Rental and deposit'})).toBeVisible();
  await expect(page.locator('.paper')).toContainText('Only real damage');
  await page.goBack();
  await expect(page.locator('mark').first()).toBeVisible();
});
test('a message in another script is said to be unread, not safe', async ({page, baseURL}) => {
  await payer(page, baseURL!);
  await page.goto('/check');
  await page.getByLabel('What they wrote').fill('जमा राशि किसी भी हालत में वापस नहीं होगी।');
  await page.getByRole('button', {name: 'Check it'}).click();
  await expect(page.getByRole('note').filter({hasText: /English/})).toBeVisible();
});

test('one question to every vendor, their answers side by side, and money out with nothing agreed', async ({page, browser, baseURL}) => {
  const o = await payer(page, baseURL!), food = await o.agreed('TEST Dinner', 'Saffron Kitchen', 240000), decor = await o.agreed('TEST Stage', 'Marigold Decor', 180000), id = randomUUID().slice(0, 8);
  await o.paid(food.project_id, 60000);
  await o.post('/api/events', {id: 'ev' + id, kind: 'marriage', title: 'TEST Wedding', currency: 'INR', city: 'Bengaluru', startDate: day(40), endDate: day(42), subEvents: [], vendors: [vendor('a' + id, 'catering', 'Saffron Kitchen', 240000, 60000, food.project_id), vendor('b' + id, 'decor', 'Marigold Decor', 180000, 0, decor.project_id), vendor('c' + id, 'music-dj', 'DJ Nikhil', 60000, 20000, null, day(12))]});
  await page.goto('/');
  await page.getByRole('link', {name: 'TEST Wedding'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'TEST Wedding'})).toBeVisible();
  await expect(page.getByText('You paid DJ Nikhil ₹20,000.00, and they have not said yes to anything in writing')).toBeVisible();
  await expect(page.getByText('₹4,80,000.00 in all')).toBeVisible();

  await page.getByLabel('What changed?').fill('More guests');
  await page.getByLabel('What do you want to ask?').fill('We are now 340, not 300. Can you do it?');
  await page.getByRole('button', {name: 'Ask 2 people'}).click();
  await expect(page.getByText('Asked. Their answers show below.').or(page.getByTestId('answers'))).not.toHaveCount(0);
  const answers = page.getByTestId('answers');
  await expect(answers.getByRole('heading', {name: 'More guests'})).toBeVisible();
  await expect(answers.getByText('No answer yet')).toHaveCount(2);

  // The caterer answers on their own page, with a price, and sees nobody else.
  const theirs = await browser.newContext(), client = await theirs.newPage();
  await client.goto('/review/' + food.token);
  await expect(client.getByText('We are now 340, not 300. Can you do it?')).toBeVisible();
  await expect(client.getByText('Marigold')).toHaveCount(0);
  const r = await theirs.request.post(`/api/review/${food.token}/side`, {headers: {Origin: baseURL!}, data: {kind: 'point_reply', request_id: randomUUID(), payload: {ref_seq: 1, to_seq: 1, reply: 'offer', text: 'Yes, 800 a plate', amount: 32000, name: 'Farida S'}}});
  expect(r.ok(), await r.text()).toBe(true);
  await theirs.close();

  await page.reload();
  await expect(answers.getByText('+₹32,000.00')).toBeVisible();
  await expect(answers.getByText(/on top of what you agreed: ₹32,000\.00/)).toBeVisible();
  await expect(page.getByText('Saffron Kitchen answered you')).toBeVisible();
});
test('"Get a yes" writes the agreement, and the event knows it when you come back', async ({page, baseURL}) => {
  const o = await payer(page, baseURL!), id = randomUUID().slice(0, 8);
  await o.post('/api/events', {id: 'ev' + id, kind: 'marriage', title: 'TEST Sangeet', currency: 'INR', startDate: day(40), subEvents: [], vendors: [vendor('c' + id, 'music-dj', 'DJ Nikhil', 60000, 0, null)]});
  await page.goto('/events');
  await page.getByRole('button', {name: /Get a yes/}).first().click();
  await expect(page.locator('.paper')).toContainText('DJ Nikhil');
  await page.getByRole('button', {name: 'Save and make the link'}).click();
  await expect(page.getByRole('tab', {name: 'Agreement'})).toBeVisible();
  await page.goto('/events');
  await expect(page.getByText('Sent, no answer yet')).toBeVisible();
  await expect(page.getByRole('link', {name: /Open ?: DJ Nikhil/}).first()).toBeVisible();
  // The plan knows it too, and does not offer to write a second one.
  await page.goto('/events?plan=1');
  await expect(page.getByRole('link', {name: 'Open the agreement'})).toBeVisible();
  await expect(page.getByRole('button', {name: /Get a yes/})).toHaveCount(0);
});

for (const look of ['a', 'e'] as const) test(`look ${look}: before a payment is recorded, it says when that is more than was agreed for now`, async ({page, baseURL}) => {
  const o = await payer(page, baseURL!, look), job = await o.agreed('TEST Kitchen', 'R. Builders', 200000, {milestones: [{id: 'a', title: 'Start', pct: 30, due: ''}, {id: 'b', title: 'Cabinets in', pct: 70, due: ''}]});
  await o.paid(job.project_id, 60000);
  await page.goto(`/?project=${job.project_id}&tab=money`);
  await expect(page.getByTestId('paid-ahead')).toHaveCount(0);
  await page.getByRole('button', {name: 'Record a payment'}).click();
  await page.getByLabel(/^Amount/).first().fill('80000');
  await expect(page.getByTestId('paid-ahead')).toContainText('₹1,40,000.00');
  await expect(page.getByTestId('paid-ahead')).toContainText('₹80,000.00');
});

test('the wall on the first day and the last stand side by side for both, and a letter says only what is on record', async ({page, browser, baseURL}) => {
  const o = await payer(page, baseURL!), flat = await o.agreed('TEST Flat 4B', 'Fictional Landlord', 150000, {deposit_pct: 100});
  await o.paid(flat.project_id, 150000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP8z4APMOGVHbHSAEEsAROxCnMTAAAAAElFTkSuQmCC', 'base64');
  await page.goto(`/?project=${flat.project_id}&tab=record`);
  const kept = page.locator('section', {has: page.locator('#kept-h')}).last();
  await kept.locator('input[type=file]').first().setInputFiles({name: 'hall.png', mimeType: 'image/png', buffer: png});
  await kept.getByLabel('Name it').fill('Hall wall');
  await kept.getByRole('button', {name: /^Keep/}).click();
  await expect(page.getByTestId('proof')).toContainText('You kept it');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), kept.getByRole('button', {name: /Take it again/}).click()]);
  await chooser.setFiles({name: 'hall-last-day.png', mimeType: 'image/png', buffer: Buffer.concat([png, Buffer.from([0])])});
  await expect(kept.getByLabel('Name it')).toHaveValue(/Hall wall/);
  await kept.getByRole('button', {name: /^Keep/}).click();
  await expect(kept.getByText('Before', {exact: true})).toBeVisible();
  await expect(kept.getByText('After', {exact: true})).toBeVisible();

  const theirs = await browser.newContext(), client = await theirs.newPage();
  await client.goto('/review/' + flat.token);
  await expect(client.getByText('Before', {exact: true})).toBeVisible();
  await theirs.close();

  const letters = page.getByTestId('letters');
  await letters.locator('summary').click();
  await letters.getByLabel('What went wrong?').fill('Sixty days have passed');
  await letters.getByLabel(/^Formal/).check();
  await expect(letters.locator('blockquote')).toContainText('Sixty days have passed.');
  await expect(letters.locator('blockquote')).toContainText('₹1,50,000.00');
  await expect(letters.locator('blockquote')).not.toContainText(/\{\w+\}/);
});

test('the payer’s pages pass axe on a phone and fit it, light and dark', async ({page, baseURL}) => {
  test.setTimeout(90_000);
  const o = await payer(page, baseURL!), food = await o.agreed('TEST Dinner', 'Saffron Kitchen', 240000), id = randomUUID().slice(0, 8);
  await o.post('/api/events', {id: 'ev' + id, kind: 'marriage', title: 'TEST Wedding', currency: 'INR', startDate: day(40), subEvents: [], vendors: [vendor('a' + id, 'catering', 'Saffron Kitchen', 240000, 60000, food.project_id), vendor('c' + id, 'music-dj', 'DJ Nikhil', 60000, 20000, null)]});
  await o.post('/api/side-ask', {projects: [food.project_id], group: 'ab12'.repeat(4), question: {topic: 'Guests', text: '340 now', wants_price: true}});
  await page.setViewportSize({width: 390, height: 844});
  const look = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); // not as a script of the page: its policy refuses those
    const bad = await page.evaluate(async () => (await (window as unknown as {axe: {run: (o: object) => Promise<{violations: {id: string; nodes: {html: string}[]}[]}>}}).axe.run({runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']})).violations.map(v => v.id + ' ' + v.nodes[0].html.slice(0, 160)));
    expect(bad, name).toEqual([]);
  };
  for (const mode of ['light', 'dark']) {
    expect((await page.request.put('/api/theme', {headers: {Origin: baseURL!}, data: {theme: 'e', mode}})).ok()).toBe(true);
    await page.goto('/events'); await expect(page.locator('html')).toHaveAttribute('data-mode', mode); await page.getByLabel('What changed?').fill('More guests'); await expect(page.getByTestId('answers')).toBeVisible(); await look('events, ' + mode);
    await page.goto('/check'); await expect(page.getByLabel('What they wrote')).toBeVisible(); await look('check, empty, ' + mode);
    await page.getByLabel('What they wrote').fill(LANDLORD); await page.getByRole('button', {name: 'Check it'}).click(); await expect(page.locator('mark')).toHaveCount(3); await look('check, read, ' + mode);
  }
});
