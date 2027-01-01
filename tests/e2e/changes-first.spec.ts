import {test, expect} from '@playwright/test';
import {createHash, randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// The moment the product is for: "can you also just…". The client asks on their own link, the owner sees
// whether it is covered and sends a price, and the client says yes with one press. Fictional data only.
test('a client asks for more, the owner prices it on the spot, and one press by the client changes the agreement', async ({page, browser, baseURL}) => {
  const H = {Origin: baseURL!}, title = 'TEST Changes first ' + Date.now();
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `changes-${randomUUID()}@example.test`, password: 'Fictional-password-123'});
  const created = await page.request.post('/api/scopes', {headers: H, data: {title, client: 'Priya', deliverables: '', items: [{id: 'a', title: '5 page website', qty: 1, unit: '', price: 40000, acceptance: ''}, {id: 'b', title: 'Logo', qty: 1, unit: '', price: 10000, acceptance: ''}], client_inputs: [], exclusions: 'Hosting', fee: 50000, currency: 'INR', revisions: 2, due: '2030-06-10', notes: '', tax_label: 'GST', tax_pct: 18}});
  const {project_id, token} = (await created.json()).scope;
  const {scope: shown} = await (await page.request.get('/api/review/' + token)).json();
  expect((await page.request.post('/api/review/' + token, {headers: H, data: {decision: 'approved', signer: 'Priya Nair', comment: '', version: 1, acknowledged: true, content_sha256: createHash('sha256').update(JSON.stringify(shown.content)).digest('hex')}})).status()).toBe(200);

  const client = await browser.newContext(), theirs = await client.newPage();
  await theirs.goto('/review/' + token);
  const changes = theirs.getByTestId('client-changes');
  const ask = async (text: string) => {
    await changes.getByRole('button', {name: 'Ask for a change'}).click();
    await expect(changes.getByLabel('Your name')).toHaveValue('Priya Nair');
    await changes.getByLabel('What do you need?').fill(text);
    await changes.getByRole('button', {name: 'Send', exact: true}).click();
    await expect(changes.getByText('Sent. It is on the signed record.')).toBeVisible();
  };
  await ask('Can you also just add an online order form?');
  await ask('Could you send the logo too?');
  await expect(changes.getByTestId('asked').getByText('Waiting for an answer')).toHaveCount(2);

  await page.goto('/?project=' + project_id);
  await expect(page.getByText('Priya asked for 2 more things')).toBeVisible();
  const form = page.getByTestId('request-1'), logo = page.getByTestId('request-2');
  await expect(form).toContainText('Not in the agreement');
  await expect(form.getByLabel('What it adds')).toHaveValue('Online order form');
  await form.getByRole('button', {name: 'Send the price to Priya'}).click(); // no price yet: it says so and sends nothing
  await expect(form.getByRole('alert')).toContainText('Enter the price');
  await form.getByLabel('Price (INR)').fill('6000');
  await form.getByLabel('Extra days').fill('3');
  await expect(form).toContainText('Priya sees +₹7,080.00 with GST. The fee goes from ₹50,000.00 to ₹56,000.00');
  await form.getByRole('button', {name: 'Send the price to Priya'}).click();
  await expect(page.getByTestId('waiting-cos')).toContainText('Online order form');
  await expect(form).toHaveCount(0);
  await expect(logo).toContainText('Already in the agreement');
  await logo.getByRole('button', {name: 'It’s included'}).click();
  await expect(logo).toHaveCount(0);

  await theirs.reload();
  const card = theirs.locator('.change-order');
  await expect(card).toContainText('Answering as Priya Nair.');
  await expect(changes.getByTestId('asked')).toContainText('Already included, no extra charge');
  await card.getByRole('button', {name: 'Approve for ₹7,080.00'}).click();
  await expect(card).toHaveCount(0);
  await expect(theirs.locator('.agreement-grid')).toContainText('₹56,000.00');

  // Something they said elsewhere: pasted, declined by the client with a reason.
  await page.reload();
  await page.getByLabel('What did they ask for?').fill('Could you also shoot photos of the dishes?');
  const typed = page.locator('.ask-card.is-new');
  await typed.getByLabel('Price (INR)').fill('9000');
  await typed.getByRole('button', {name: 'Send the price to Priya'}).click();
  await expect(page.getByTestId('waiting-cos')).toContainText('₹9,000.00');
  await expect(page.getByLabel('What did they ask for?')).toHaveValue('');
  await theirs.reload();
  await card.getByRole('button', {name: 'Decline'}).click();
  await card.getByLabel('What is the reason? The creator reads this.').fill('We have a photographer');
  await card.getByRole('button', {name: 'Send my no'}).click();
  await expect(card).toHaveCount(0);
  const {ledger} = await (await page.request.get('/api/review/' + token)).json();
  expect(ledger.agreement.fee).toBe(56000);
  expect(ledger.entries.map((e: {kind: string; actor: string}) => e.kind + ':' + e.actor)).toEqual(['change_request:client', 'change_request:client', 'change_order:owner', 'request_answer:owner', 'settle:client', 'change_order:owner', 'settle:client']);
  await client.close();
});
