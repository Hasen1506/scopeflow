import {readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {OLD_LOOK} from './old-look';
import {signInApi} from './session';
import {ack} from '../support/local.mjs';

// Two looks, one app: the owner switches whenever they like, nothing about their agreements changes, and a client
// sees the look of the person who wrote to them. Fictional data only.
const require = createRequire(import.meta.url);
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const html = (page: Page) => page.locator('html');

async function owner(page: Page, baseURL: string, look: 'a' | 'e', mode = 'light') {
  const H = {Origin: baseURL};
  await signInApi(page.request, baseURL, {name: 'Asha', email: `look-${randomUUID()}@example.test`});
  expect((await page.request.put('/api/theme', {headers: H, data: {theme: look, mode}})).ok()).toBe(true);
  const post = async (path: string, data: object) => { const r = await page.request.post(path, {headers: H, data}); expect(r.ok(), path + ' ' + await r.text()).toBe(true); return r.json(); };
  const pending = async (title: string, client: string, extra: object = {}) => (await post('/api/scopes', {title, client, deliverables: '', items: [{id: 'a', title: 'Label design', qty: 1, unit: '', price: 40000, acceptance: ''}], client_inputs: [], exclusions: 'Printing', fee: 40000, currency: 'INR', revisions: 2, due: day(30), notes: '', ...extra})).scope as {project_id: string; token: string};
  const agreed = async (...a: Parameters<typeof pending>) => { const s = await pending(...a); await post('/api/review/' + s.token, await ack(baseURL, s.token, {decision: 'approved', signer: 'Kavya N', comment: '', version: 1})); return s; };
  return {post, pending, agreed};
}
/** Everything one agreement can be waiting for, on both sides. */
async function busy(page: Page, baseURL: string, look: 'a' | 'e', mode?: string) {
  const o = await owner(page, baseURL, look, mode), job = await o.agreed('TEST Packaging', 'Kaveri Foods');
  await o.post(`/api/review/${job.token}/payment-claim`, {purpose: 'balance', amount_minor: 1500000, method: 'upi', utr: '4' + String(Date.now()).slice(-11), payer_name: 'Kavya N'});
  await o.post(`/api/scopes/${job.project_id}/ledger`, {kind: 'change_order', baseline_version: 1, payload: {title: 'Two more labels', reason: 'Asked on a call', request_quote: '', add_items: [{id: 'c', title: 'Two more labels', qty: 1, unit: '', price: 8000, acceptance: ''}], remove_item_ids: [], fee_delta: 8000, days_delta: 0, revisions_delta: 0}});
  await o.post(`/api/review/${job.token}/request`, {text: 'Can the back also be in Tamil?', name: 'Kavya N'});
  const sent = await o.pending('TEST Signboard', 'Mira Café');
  return {...o, job, sent};
}

test('someone who never chose gets the new look everywhere, and the old one stays for whoever wants it', async ({page, browser, baseURL}) => {
  // Signed out: the sign-in form stands alone, without the old look's engraving, light or dark as the device is.
  for (const path of ['/auth/sign-in', '/auth/sign-up', '/no-such-page']) {
    await page.goto(path);
    await expect(html(page)).toHaveAttribute('data-theme', 'e');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await expect(page.locator('.auth-aside img')).toBeHidden();
  }
  await page.emulateMedia({colorScheme: 'dark'}); await expect(html(page)).toHaveAttribute('data-scheme', 'dark');
  await page.emulateMedia({colorScheme: 'light'}); await expect(html(page)).toHaveAttribute('data-scheme', 'light');
  // The way back can be read on the dark band at the foot of the first page.
  await page.goto('/');
  const back = page.getByRole('button', {name: 'Back to the old look'}), ink = (l: typeof back) => l.evaluate(e => getComputedStyle(e).color);
  expect(await ink(back)).toBe(await ink(page.getByText('ContractLock · Early access')));
  // A pasted chat becomes the page they write on.
  await page.getByRole('button', {name: 'Paste a chat'}).click();
  await page.getByLabel('Your WhatsApp chat, email or notes').fill('Priya Nair: Hi! We need a 5 page website and a logo for our cafe\nMe: ₹50,000 total, 2 rounds of changes included\nPriya Nair: Ok done');
  await page.getByRole('button', {name: 'Open the draft'}).click();
  for (const words of ['5 page website and logo', 'Priya Nair', '₹50,000']) await expect(page.locator('.paper')).toContainText(words);

  const owned = await browser.newContext({baseURL}), o = await owned.newPage(), H = {Origin: baseURL!};
  await signInApi(owned.request, baseURL!, {name: 'Asha', email: `look-${randomUUID()}@example.test`});
  const sent = (await (await owned.request.post('/api/scopes', {headers: H, data: {title: 'TEST Shelves', client: 'Nila Arts', deliverables: 'Shelves', exclusions: '', fee: 9000, currency: 'INR', revisions: 1, due: '', notes: ''}})).json()).scope;
  await o.goto('/');
  await expect(o.getByText('Nila Arts has your agreement')).toBeVisible();
  const visitor = await browser.newContext({baseURL}), v = await visitor.newPage();
  for (const path of ['/review/', '/pay/']) { await v.goto(path + sent.token); await expect(html(v)).toHaveAttribute('data-theme', 'e'); }
  // Going back is one press, and their client's page goes with them.
  await o.getByRole('button', {name: 'Back to the old look'}).click();
  await expect(html(o)).toHaveAttribute('data-theme', 'a');
  await expect.poll(async () => (await (await owned.request.get('/api/theme')).json()).theme).toBe('a');
  await v.goto('/review/' + sent.token);
  await expect(html(v)).toHaveAttribute('data-theme', 'a'); await expect(html(v)).toHaveAttribute('data-scheme', 'dark');
  await visitor.close(); await owned.close();
  const kept = await browser.newContext({baseURL, storageState: OLD_LOOK}), k = await kept.newPage();
  await k.goto('/auth/sign-in'); await expect(html(k)).toHaveAttribute('data-theme', 'a'); await expect(k.locator('.auth-aside img')).toBeVisible();
  await kept.close();
});

test('the three answers on the first page become the agreement and survive signing up', async ({page}) => {
  await page.goto('/');
  await page.getByLabel('Who is it for?').fill('Anbu Textiles');
  await page.getByLabel('What will you do?').fill('Diwali lookbook');
  await page.getByRole('combobox', {name: 'Currency'}).selectOption('INR');
  await page.locator('.lp-form input[type=number]').fill('85000');
  await page.getByRole('button', {name: 'Write an agreement'}).first().click();
  const sheet = page.locator('.paper'), theirs = async () => { for (const words of ['Diwali lookbook', 'Anbu Textiles', '₹85,000']) await expect(sheet).toContainText(words); };
  await theirs();
  await page.getByRole('link', {name: 'Create a free account to get the link'}).click();
  await page.getByLabel('Your name').fill('Landing Owner');
  await page.getByLabel('Email').fill(`landing-${randomUUID()}@example.test`);
  await page.getByLabel('Password', {exact: true}).fill('Fictional-password-123');
  await page.getByRole('button', {name: 'Create account'}).click();
  await theirs();
  await page.getByRole('button', {name: 'Save and make the link'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Diwali lookbook'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Copy link to send'})).toBeVisible();
});

test('the owner switches to the new look and back; the choice follows the account and the agreements stay the same', async ({page, browser, baseURL}) => {
  const {job} = await busy(page, baseURL!, 'a', 'dark');
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-theme', 'a');
  await expect(page.getByRole('tab', {name: /Projects \(2\)/})).toBeVisible();
  await page.getByRole('button', {name: 'Try the new look'}).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'e');
  await expect(page.getByRole('heading', {level: 1, name: /waiting for you/})).toBeVisible();
  await expect(page.getByText('Kaveri Foods says they paid ₹15,000.00')).toBeVisible();
  await expect(page.getByText('Mira Café has your agreement')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/api/theme')).json()).theme).toBe('e');

  // Another browser, nothing stored: the same look, once signed in.
  const other = await browser.newContext({storageState: {cookies: await page.context().cookies(), origins: []}}), second = await other.newPage();
  await second.goto('/');
  await expect(html(second)).toHaveAttribute('data-theme', 'e');
  await other.close();

  // An address works in both looks.
  await page.goto('/?project=' + job.project_id);
  await expect(page.getByRole('tab', {name: 'Agreement'})).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', {name: 'Back to the old look'}).click();
  await expect(html(page)).toHaveAttribute('data-theme', 'a');
  await expect(html(page)).toHaveAttribute('data-scheme', 'dark');
  await expect(page.getByRole('heading', {level: 1, name: 'TEST Packaging'})).toBeVisible();
  await expect(page.locator('#step-payment')).toBeVisible();
});

test('today: the payment they reported is answered in two clicks and lands on the record', async ({page, baseURL}) => {
  const {job} = await busy(page, baseURL!, 'e');
  await page.goto('/');
  await page.getByRole('button', {name: 'Yes, it arrived'}).click();
  await expect(page.getByText('Neither of you can take it back')).toBeVisible();
  await page.getByRole('button', {name: 'Yes, ₹15,000.00 is in my account'}).click();
  await expect(page.getByText('Kaveri Foods says they paid')).toHaveCount(0);
  await expect(page.getByText(/₹15,000\.00 of ₹40,000\.00 in/)).toBeVisible();
  const led = await (await page.request.get(`/api/scopes/${job.project_id}/ledger`)).json();
  expect(led.entries.filter((e: {kind: string}) => e.kind === 'payment_received')).toHaveLength(1);
});

test('one agreement: four tabs, each with its own address; Back, a reload and a section link do what people expect', async ({page, baseURL}) => {
  const {job} = await busy(page, baseURL!, 'e'), at = '/?project=' + job.project_id, tab = (name: string) => page.getByRole('tab', {name: new RegExp('^' + name)});
  await page.goto('/');
  await page.getByRole('button', {name: 'TEST Packaging'}).click();
  await expect(tab('Agreement')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(at);
  await expect(tab('Changes')).toContainText('waiting for you');
  await expect(tab('Money')).toContainText('waiting for you');
  await tab('Money').click();
  await expect(page).toHaveURL(at + '&tab=money');
  await expect(page.getByRole('tabpanel')).toHaveCount(1);
  await expect(page.getByText('₹40,000.00 is still to come')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Record')).toBeFocused();
  await expect(page.getByRole('row', {name: /Kavya N.*Said yes to version 1/})).toBeVisible();
  await page.reload();
  await expect(tab('Record')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(page.getByRole('heading', {level: 1, name: /waiting for you/})).toBeVisible();
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expect(tab('Record')).toHaveAttribute('aria-selected', 'true');
  // Agreed words are not edited: the way to change them is a change they say yes to.
  await tab('Agreement').click();
  await page.getByRole('button', {name: 'Change something'}).click();
  await expect(tab('Changes')).toHaveAttribute('aria-selected', 'true');
});

test('a new agreement starts with the side you are on, and never asks about a draft before you choose', async ({page, baseURL}) => {
  await owner(page, baseURL!, 'e');
  await page.goto('/');
  await page.getByRole('link', {name: 'New agreement'}).or(page.getByRole('button', {name: 'New agreement'})).first().click();
  await expect(page).toHaveURL('/?new=1');
  await page.getByRole('radio', {name: 'I am paying'}).check();
  await expect(page.getByRole('heading', {level: 1, name: 'Before you pay'})).toBeVisible();
  for (const [name, href] of [['Check what they sent you', '/check'], ['Plan an event', '/events'], ['Keep photos and messages', '/vault']]) await expect(page.getByRole('link', {name: new RegExp(name)})).toHaveAttribute('href', href);
  await page.getByRole('button', {name: 'Write it yourself'}).click();
  // NL-30: there is somewhere to write straight away, and an untouched page is not something to keep or be asked about.
  await expect(page.getByRole('textbox', {name: 'What is this about?'})).toBeFocused();
  await page.goto('/?new=1'); await page.getByRole('radio', {name: 'I am paying'}).check();
  await page.getByRole('button', {name: 'Write it yourself'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('textbox', {name: 'What is this about?'}).fill('TEST Kitchen paint');
  await expect.poll(async () => (await (await page.request.get('/api/unsaved-draft')).json()).draft).toMatchObject({title: 'TEST Kitchen paint', payer: 'sender'});
  await page.getByRole('button', {name: 'Next', exact: true}).click();
  await page.getByRole('textbox', {name: 'Who are you paying?'}).fill('TEST Painter');
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', {name: 'What will they do for you?'}).pressSequentially('Two coats, kitchen walls');
  await expect.poll(async () => (await (await page.request.get('/api/unsaved-draft')).json()).draft.items?.map((i: {title: string}) => i.title)).toEqual(['Two coats, kitchen walls']);
  await page.goto('/?new=1');
  await expect(page.getByRole('heading', {level: 1, name: 'What did you agree?'})).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('navigation', {name: 'Main'}).getByText('Today').click();
  await expect(page.getByText('TEST Kitchen paint')).toBeVisible();
});

test('the client sees the look of whoever wrote to them, and Etched when they keep the old one', async ({page, browser, baseURL}) => {
  const fresh = await owner(page, baseURL!, 'e'), theirs = await fresh.agreed('TEST Menu', 'Mira Café');
  const visitor = await browser.newContext(), v = await visitor.newPage();
  for (const path of ['/review/', '/pay/']) {
    await v.goto(path + theirs.token);
    await expect(html(v)).toHaveAttribute('data-theme', 'e');
    await expect(html(v)).toHaveAttribute('data-scheme', 'light');
  }
  const old = await browser.newContext({baseURL}), oldPage = await old.newPage(), sender = await owner(oldPage, baseURL!, 'a'), s = await sender.pending('TEST Poster', 'Nila Arts');
  await v.goto('/review/' + s.token);
  await expect(html(v)).toHaveAttribute('data-theme', 'a');
  await visitor.close(); await old.close();
});

for (const mode of ['light', 'dark']) test(`the new look in ${mode}: nothing is wider than a small phone and axe finds nothing serious`, async ({page, baseURL}) => {
  test.setTimeout(120_000);
  const {job, sent} = await busy(page, baseURL!, 'e', mode), at = '/?project=' + job.project_id, problems: string[] = [];
  page.on('pageerror', e => problems.push(e.message.split('\n')[0]));
  for (const path of ['/', '/?new=1', at, at + '&tab=changes', at + '&tab=money', at + '&tab=record', '/money', '/you', '/review/' + sent.token, '/pay/' + job.token]) {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto(path, {waitUntil: 'load'});
    await page.locator('main h1, main h2').first().waitFor();
    await expect(page.locator('.skeleton')).toHaveCount(0, {timeout: 15_000});
    await expect(html(page)).toHaveAttribute('data-theme', 'e');
    await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
    await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); // not as a script of the page: its policy refuses those
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({width, height: 800});
      await page.waitForTimeout(150);
      if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) problems.push(`${path} is wider than ${width}px`);
      if (width === 320) continue;
      const found = await page.evaluate(async () => {
        const axe = (window as unknown as {axe: {run: (c: Document, o: object) => Promise<{violations: {id: string; impact: string; nodes: {target: string[]; failureSummary: string}[]}[]}>}}).axe;
        const r = await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']}, resultTypes: ['violations']});
        return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id} ×${v.nodes.length} (${v.nodes[0].target.join(' ')}: ${v.nodes[0].failureSummary})`);
      });
      for (const f of found) problems.push(`${path} at ${width}px: ${f}`);
    }
  }
  expect(problems).toEqual([]);
});
