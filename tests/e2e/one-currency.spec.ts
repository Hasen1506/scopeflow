import {test, expect} from '@playwright/test';
import {createHash, randomUUID} from 'node:crypto';
import {signInApi} from './session';

// MON-02: a version in another currency, waiting when money is recorded, cannot be approved. Both sides are told why
// before anyone tries, and the client can still ask for a change. Fictional data only.
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const scope = (over = {}) => ({title: 'TEST One currency ' + Date.now(), client: 'Priya', deliverables: 'A logo', exclusions: '', fee: 1000, currency: 'INR', revisions: 2, due: '', notes: '', ...over});

test('a waiting version in another currency than the money on record: no Approve, a reason, and a way back', async ({page, browser, baseURL}) => {
  const rq = page.request, H = {Origin: baseURL!};
  const send = async (path: string, data: object) => { const r = await rq.post(path, {headers: H, data}); expect(r.ok(), `${path}: ${await r.text()}`).toBe(true); return r.json(); };
  await signInApi(rq, baseURL!, {name: 'TEST Asha', email: `currency-${randomUUID()}@example.test`});
  const {project_id, token} = (await send('/api/scopes', scope())).scope;
  const shown = (await (await rq.get('/api/review/' + token)).json()).scope;
  await send('/api/review/' + token, {decision: 'approved', signer: 'Priya Nair', comment: '', version: 1, acknowledged: true, content_sha256: sha(JSON.stringify(shown.content))});
  const v2 = (await send('/api/scopes/' + project_id, {content: scope({currency: 'USD', fee: 20}), expected_version: 1})).scope;
  await send(`/api/scopes/${project_id}/ledger`, {kind: 'payment_received', baseline_version: 1, payload: {amount: 400, method: 'upi', received: new Date().toISOString().slice(0, 10), note: ''}});

  await page.goto('/?project=' + project_id);
  await expect(page.getByTestId('other-currency')).toContainText('it is in USD, and money is already recorded in INR');

  const client = await browser.newContext(), theirs = await client.newPage();
  await theirs.goto('/review/' + v2.token);
  await expect(theirs.getByTestId('currency-fixed')).toContainText('can’t be approved');
  await expect(theirs.getByRole('button', {name: 'Approve this scope'})).toHaveCount(0);
  await theirs.getByLabel('Your name').fill('Priya Nair');
  await theirs.locator('#decision-comment').fill('In rupees, please');
  await theirs.getByRole('button', {name: 'Request changes'}).click();
  await expect(theirs.getByTestId('decision-comment-shown')).toHaveText('In rupees, please');
  await client.close();
});
