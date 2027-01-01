// MON-17: a payment goes on a record nobody can edit. One extra zero must be asked about before it is saved,
// and an overpayment must be called one, on both sides.
import {expect, test} from '@playwright/test';
import {signInApi} from './session';
import {ack} from '../support/local.mjs';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

test('an amount above what is due is asked about once, then named as an overpayment on both sides', async ({browser, baseURL}) => {
  const owner = await browser.newContext(), headers = {Origin: baseURL!};
  await signInApi(owner.request, baseURL!, {name: 'TEST Typo', email: `typo-${Date.now()}@example.test`});
  const {scope} = await (await owner.request.post('/api/scopes', {headers, data: {title: 'TEST Extra zero', client: 'TEST Ravi Traders', deliverables: 'Logo files', exclusions: '', fee: 18000, currency: 'INR', revisions: 2, due: '', notes: ''}})).json();
  const decided = await owner.request.post('/api/review/' + scope.token, {headers: {...headers, Cookie: ''}, data: await ack(baseURL!, scope.token, {decision: 'approved', signer: 'TEST Ravi', comment: '', version: 1})});
  expect(decided.status()).toBe(200);
  const entries = async () => (await (await owner.request.get(`/api/scopes/${scope.project_id}/ledger`)).json()).entries.length;
  const page = await owner.newPage();
  await page.goto('/?project=' + scope.project_id);
  await page.getByRole('button', {name: /TEST Extra zero/}).first().click({timeout: 5000}).catch(() => { /* already open */ });
  await page.getByRole('button', {name: 'Record a payment'}).click();
  await page.getByLabel(/Amount received/).fill('180000');
  await page.getByRole('button', {name: 'Record payment'}).click();
  await expect(page.getByRole('alert').filter({hasText: '₹1,62,000.00 more than the ₹18,000.00 still due'})).toBeVisible();
  expect(await entries(), 'nothing is saved yet').toBe(0);
  await page.getByRole('button', {name: 'Yes, record ₹1,80,000.00'}).click();
  await expect(page.getByText('Paid in full, and ₹1,62,000.00 more than agreed')).toBeVisible();
  expect(await entries()).toBe(1);
  const client = await (await browser.newContext()).newPage();
  await client.goto('/review/' + scope.token);
  await expect(client.getByTestId('agreement-now').getByText('Paid in full, and ₹1,62,000.00 more than agreed')).toBeVisible();
  await owner.close();
});
