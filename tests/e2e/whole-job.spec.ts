import {test, expect, type Browser, type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// What playing whole jobs with several people turned up, in a browser: a lost connection, two open tabs, a
// shared laptop, two more signatures, a monthly fee, and an owner who is the one paying. Fictional data only.
const LOG = process.env.SCOPEFLOW_OTP_DEV_LOG ?? '';
const scope = (over = {}) => ({title: 'TEST Job ' + Date.now(), client: 'Dosa Point', deliverables: '', items: [{id: 'a', title: '5 page website', qty: 1, unit: '', price: 40000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 40000, currency: 'INR', revisions: 2, due: '2027-03-01', notes: '', ...over});
const enter = (page: Page, baseURL: string, name = 'Asha') => signInApi(page.request, baseURL, {name, email: `job-${randomUUID()}@example.test`});
async function make(page: Page, baseURL: string, over = {}) {
  const r = await page.request.post('/api/scopes', {headers: {Origin: baseURL}, data: scope(over)});
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).scope as {project_id: string; token: string};
}
const guest = async (browser: Browser, over = {}) => (await browser.newContext(over)).newPage();
async function sayYes(page: Page, token: string, name: string) {
  await page.goto('/review/' + token);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', {name: 'Approve this scope'}).click();
}

test('a client who loses the connection keeps what they typed and can answer again at once', async ({page, browser, baseURL}) => {
  await enter(page, baseURL!);
  const {token} = await make(page, baseURL!), client = await guest(browser);
  await client.goto('/review/' + token);
  await client.getByLabel('Your name').fill('Hema R');
  await client.getByRole('checkbox').check();
  await client.context().setOffline(true);
  await client.getByRole('button', {name: 'Approve this scope'}).click();
  await expect(client.locator('#decide-error')).toContainText(/offline|connection/i);
  await expect(client.getByTestId('decide-cooldown')).toHaveCount(0);
  await client.context().setOffline(false);
  await client.getByRole('button', {name: 'Approve this scope'}).click();
  await expect(client.getByTestId('approval-success')).toContainText('Recorded for Hema R');
});

test('edits made in a second tab survive a version saved in the first', async ({page, baseURL}) => {
  await enter(page, baseURL!);
  const {project_id} = await make(page, baseURL!), other = await page.context().newPage();
  const edit = async (tab: Page, price: string) => {
    await tab.goto('/?project=' + project_id);
    await tab.locator('summary, button').filter({hasText: /^(Revise|Edit)/}).first().click();
    await tab.getByLabel(/^Price/).first().fill(price);
  };
  await edit(page, '41000');
  await edit(other, '45000');
  await page.getByRole('button', {name: /Save new version/}).click();
  await expect(page.getByText(/Version 2 saved/).first()).toBeVisible();
  await other.getByRole('button', {name: /Save new version/}).click();
  await expect(other.getByText(/Version 2 was saved from another tab or device/).first()).toBeVisible();
  await expect(other.getByLabel(/^Price/).first()).toHaveValue(/45,?000/);
  await other.getByRole('button', {name: /Save new version/}).click();
  await expect(other.getByText(/Version 3 saved/).first()).toBeVisible();
});

test('a link to a project asks for sign-in, and never opens it in someone else’s account', async ({page, browser, baseURL}) => {
  await enter(page, baseURL!, 'Farah');
  const {project_id, token} = await make(page, baseURL!, {client: 'Secret Client'});
  const stranger = await guest(browser);
  await stranger.goto('/?project=' + project_id);
  await expect(stranger).toHaveURL(/\/auth\/sign-in\?return_to=/);
  await enter(stranger, baseURL!, 'Gopal');
  await stranger.goto('/?project=' + project_id);
  await expect(stranger.getByText(/That project is not in this account/)).toBeVisible();
  await expect(stranger.locator('body')).not.toContainText('Secret Client');
  // The owner on their own client link is told whose page it is.
  await page.goto('/review/' + token);
  await expect(page.getByText('This is your client’s page.')).toBeVisible();
});

test('after the client’s yes, the owner is handed the links of everyone who still has to sign', async ({page, browser, baseURL}) => {
  expect(LOG, 'SCOPEFLOW_OTP_DEV_LOG (CI sets it)').toBeTruthy();
  await enter(page, baseURL!);
  const {project_id, token} = await make(page, baseURL!);
  const saved = await page.request.patch('/api/scopes/' + project_id, {headers: {Origin: baseURL!}, data: {cosigners: [{id: 'finance', role: 'Finance', name: 'Anand K', email: 'anand.k@example.test'}]}});
  expect(saved.status(), await saved.text()).toBe(200);
  const client = await guest(browser);
  await sayYes(client, token, 'Dosa Owner');
  await expect(client.getByTestId('approval-success')).toContainText('Still to sign: Finance.');
  await page.goto('/?project=' + project_id);
  await expect(page.getByText('Finance still has to sign')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Copy link for Finance'})).toBeVisible();
  const {cosign_links} = await (await page.request.get('/api/scopes/' + project_id)).json(), finance = await guest(browser);
  await finance.goto(cosign_links[0].cosign_path);
  await finance.getByLabel('Your name').fill('Anand K');
  await finance.getByRole('checkbox').check();
  const codes = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(l => l.code && l.email === 'anand.k@example.test') : [], before = codes().length;
  await finance.getByRole('button', {name: 'Countersign'}).click();
  await expect(finance.getByLabel('6-digit code')).toBeVisible();
  await expect.poll(() => codes().length).toBeGreaterThan(before);
  await finance.getByLabel('6-digit code').fill(codes().at(-1)!.code);
  await expect(finance.getByText('Countersigned').first()).toBeVisible();
  await page.reload();
  await expect(page.getByText('Finance still has to sign')).toHaveCount(0);
});

test('a monthly retainer says so to the client, and a new month adds its fee', async ({page, browser, baseURL}) => {
  await enter(page, baseURL!);
  const items = [{id: 'posts', title: 'Posts', qty: 12, unit: 'posts', price: null, acceptance: ''}];
  const {project_id, token} = await make(page, baseURL!, {items, fee: 30000, tax_pct: 18, tax_label: 'GST', engagement: 'retainer', retainer: {period: 'monthly', quotas: [{item_id: 'posts', qty: 12}], carry_over: 'none', renewal: 'auto'}});
  const client = await guest(browser);
  await client.goto('/review/' + token);
  await expect(client.locator('.paper')).toContainText('Monthly fee');
  await expect(client.getByTestId('per-month')).toContainText('for one month');
  await sayYes(client, token, 'Mina');
  await expect(client.getByTestId('approval-success')).toBeVisible();
  await page.goto('/?project=' + project_id);
  await page.getByRole('button', {name: /^Start \w+ \d{4}/}).click();
  await page.getByRole('button', {name: /^Close \w+ \d{4}/}).click();
  await expect(page.getByRole('dialog').or(page.getByRole('alertdialog'))).toContainText('its fee is added to what your client owes');
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', {name: /^Close \w+ \d{4}/}).click();
  await expect(page.locator('.pay-grid')).toContainText('2 months at ₹30,000.00');
  await expect(page.locator('.pay-grid')).toContainText('₹70,800.00');
  await expect(page.getByText('₹70,800.00 is still to collect')).toBeVisible();
  await client.reload();
  await expect(client.getByTestId('agreement-now')).toContainText('Fee for 2 months at ₹30,000.00');
});

test('a person who will be paid never reads that they may be asked for a deposit', async ({page, browser, baseURL}) => {
  await enter(page, baseURL!, 'Hotel Sea View');
  const {token} = await make(page, baseURL!, {client: 'Ravi Painters', payer: 'sender', deposit_pct: 25}), painter = await guest(browser);
  await painter.goto('/review/' + token);
  await expect(painter.getByText('Approving does not charge you. The person who sent this pays you.')).toBeVisible();
  await expect(painter.locator('body')).not.toContainText('Razorpay or Stripe');
});

test('the sheet can be read before the page’s code arrives, and that is not counted as opened', async ({page, browser, baseURL}) => {
  await enter(page, baseURL!);
  const {project_id, token} = await make(page, baseURL!), slow = await guest(browser, {javaScriptEnabled: false});
  const mine = async () => (await (await page.request.get('/api/overview')).json()).projects.find((p: {project_id: string}) => p.project_id === project_id);
  // A chat app fetches the page for its preview: that is nobody opening it.
  expect(await (await fetch(baseURL + '/review/' + token)).text()).toContain('5 page website');
  expect((await mine()).viewed).toBeNull();
  await slow.goto('/review/' + token);
  await expect(slow.locator('.paper')).toContainText('5 page website');
  await expect(slow.locator('.paper')).toContainText('₹40,000.00');
  const client = await guest(browser);
  await client.goto('/review/' + token);
  await expect(client.getByLabel('Your name')).toBeVisible();
  expect((await mine()).viewed.count).toBeGreaterThan(0);
  // Nothing is sent ahead for a link that no longer asks for an answer.
  await page.request.post(`/api/scopes/${project_id}/review-link`, {headers: {Origin: baseURL!}, data: {version: 1, action: 'revoke'}});
  await slow.reload();
  await expect(slow.locator('body')).not.toContainText('5 page website');
});
