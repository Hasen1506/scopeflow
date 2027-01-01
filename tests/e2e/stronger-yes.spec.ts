import {test, expect, type Page} from '@playwright/test';
import {createHash, randomUUID} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// The client's side of a yes that holds: press first, type six digits second, and see the agreement as it is
// today. Fictional data only.
const LOG = process.env.SCOPEFLOW_OTP_DEV_LOG ?? '';
const item = {id: 'a', title: '5 page website', qty: 1, unit: '', price: 40000, acceptance: ''};
const scope = (over = {}) => ({title: 'TEST Yes ' + Date.now(), client: 'Priya', deliverables: '', items: [item], client_inputs: [], exclusions: '', fee: 40000, currency: 'INR', revisions: 2, due: '2027-03-01', notes: '', ...over});
async function typeCode(page: Page, versionId: string, after = 0) {
  const codes = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(l => l.version_id === versionId && l.code) : [];
  await expect.poll(() => codes().length).toBeGreaterThan(after);
  await page.getByLabel('6-digit code').fill(codes().at(-1)!.code);
  return codes().length;
}

test('the client presses Approve, types the code, and later sees the agreement with its change in it', async ({page, browser, baseURL}) => {
  expect(LOG, 'SCOPEFLOW_OTP_DEV_LOG (CI sets it)').toBeTruthy();
  const H = {Origin: baseURL!};
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `yes-${randomUUID()}@example.test`, password: 'Fictional-password-123'});
  const {project_id, token, id} = (await (await page.request.post('/api/scopes', {headers: H, data: scope()})).json()).scope;

  // The owner: the link says who can answer on it; saving the address turns the code on.
  await page.goto('/?project=' + project_id);
  const note = page.getByTestId('link-note');
  await expect(note).toContainText('Anyone with this link can read this version and decide on it.');
  await note.getByLabel('Client email').fill('priya@example.test');
  await note.getByRole('button', {name: 'Save'}).click();
  await expect(note).toContainText('they need the 6-digit code we send to priya@example.test');

  const client = await browser.newContext(), theirs = await client.newPage();
  await theirs.goto('/review/' + token);
  await expect(theirs.getByTestId('asked-to-agree')).toBeVisible();
  await expect(theirs.getByTestId('code-note')).toContainText('p***@e***.test');
  await theirs.getByLabel('Your name').fill('Priya Nair');
  await theirs.getByRole('checkbox').check();
  await theirs.getByRole('button', {name: 'Approve this scope'}).click();
  await expect(theirs.getByText('Check your email')).toBeVisible();
  await expect(theirs.getByLabel('6-digit code')).toBeFocused();
  // A wrong code says so and keeps the form; going back keeps the name.
  await theirs.getByLabel('6-digit code').fill('000000');
  await expect(theirs.getByRole('alert').filter({hasText: /code/i})).toBeVisible();
  await theirs.getByRole('button', {name: 'Go back'}).click();
  await expect(theirs.getByLabel('Your name')).toHaveValue('Priya Nair');
  await theirs.getByRole('button', {name: 'Approve this scope'}).click();
  await expect(theirs.getByText(/A code went out a moment ago/)).toBeVisible();
  const sent = await typeCode(theirs, id);
  await expect(theirs.getByTestId('approval-success')).toBeVisible();

  // A change, with a code of its own.
  const co = {title: 'Booking form', reason: '', request_quote: '', add_items: [{id: 'c1', title: 'Booking form', qty: 1, unit: '', price: 6000, acceptance: ''}], remove_item_ids: [], fee_delta: 6000, days_delta: 2, revisions_delta: 0};
  expect((await page.request.post(`/api/scopes/${project_id}/ledger`, {headers: H, data: {kind: 'change_order', baseline_version: 1, payload: co, request_id: randomUUID()}})).status()).toBe(201);
  await theirs.reload();
  await theirs.locator('.change-order').getByRole('button', {name: 'Approve for ₹6,000.00'}).click();
  await typeCode(theirs, id, sent);
  const sheet = theirs.locator('.paper').first();
  await expect(sheet).toContainText('THE AGREEMENT TODAY');
  await expect(sheet).toContainText('Added by change 1');
  await expect(sheet.locator('.scope-stats')).toContainText('₹46,000.00');
  await expect(theirs.getByRole('heading', {level: 1})).toHaveCount(1);

  // The owner reads the same sheet.
  await page.reload();
  const mine = page.locator('.preview-col .paper');
  await expect(mine).toContainText('THE AGREEMENT TODAY');
  await expect(mine.locator('.scope-stats')).toContainText('₹46,000.00');
  await client.close();
});

test('someone who hires a vendor records a payment, and the vendor says on the link whether it arrived', async ({page, browser, baseURL}) => {
  const H = {Origin: baseURL!};
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `pay-${randomUUID()}@example.test`, password: 'Fictional-password-123'});
  const {project_id, token} = (await (await page.request.post('/api/scopes', {headers: H, data: scope({payer: 'sender', client: 'Fictional Caterers'})})).json()).scope;
  const {scope: shown} = await (await page.request.get('/api/review/' + token)).json();
  expect((await page.request.post('/api/review/' + token, {headers: H, data: {decision: 'approved', signer: 'Ravi Kumar', comment: '', version: 1, acknowledged: true, content_sha256: createHash('sha256').update(JSON.stringify(shown.content)).digest('hex')}})).status()).toBe(200);
  const received = new Date().toISOString().slice(0, 10);
  for (const [amount, reference] of [[10000, 'UTR-TEST-1'], [5000, 'UTR-TEST-2']]) expect((await page.request.post(`/api/scopes/${project_id}/ledger`, {headers: H, data: {kind: 'payment_received', baseline_version: 1, payload: {amount, method: 'upi', received, reference, note: ''}}})).status()).toBe(201);

  const vendor = await browser.newContext(), theirs = await vendor.newPage();
  await theirs.goto('/review/' + token);
  const sent = theirs.getByTestId('payments-sent');
  await sent.locator('#sent-1').getByRole('button', {name: 'Yes, it arrived'}).click();
  await expect(sent.locator('#sent-1')).toContainText('Ravi Kumar confirmed on');
  await sent.locator('#sent-2').getByRole('button', {name: 'It has not arrived'}).click();
  await sent.locator('#sent-2').getByLabel(/helps them trace it/).fill('Only the first one shows');
  await sent.locator('#sent-2').getByRole('button', {name: 'Send', exact: true}).click();
  await expect(sent.locator('#sent-2')).toContainText('has not arrived');

  await page.goto('/?project=' + project_id);
  await expect(page.getByText('Ravi Kumar confirmed it arrived', {exact: false})).toBeVisible();
  await expect(page.getByText('Ravi Kumar says it has not arrived', {exact: false}).first()).toBeVisible();
  await expect(page.getByText('Only the first one shows').first()).toBeVisible();
  await vendor.close();
});
