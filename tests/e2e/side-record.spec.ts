import {test, expect, type Page} from '@playwright/test';
import {createHash, randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// What people argue about later: how it looked on the first day, what was said on the phone, and what a change
// would cost. The owner keeps photos and asks; the client answers on their link, on a phone. Fictional data only.
const SHOTS = process.env.SIDE_SHOTS;
const shot = async (page: Page, name: string) => { if (!SHOTS) return; await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => undefined); } }); await page.waitForTimeout(400); await page.screenshot({path: `${SHOTS}/${name}.png`, fullPage: true}); };
/** A drawn "photo", so the test holds no real picture. */
async function picture(page: Page, words: string) {
  const p = await page.context().newPage();
  await p.setViewportSize({width: 900, height: 700});
  await p.setContent(`<body style="margin:0;background:linear-gradient(#cdbfa6 62%,#7d6a52 62%);font:700 40px sans-serif;color:#4a3a28"><p style="padding:30px">${words}</p><div style="position:absolute;left:320px;top:150px;width:240px;height:200px;background:#a9c8d8;border:14px solid #fff"></div></body>`);
  const buffer = await p.screenshot(); await p.close(); return buffer;
}

test('photos and a phone call go on the record, the client says yes to them, and a question becomes a change', async ({page, browser, baseURL}) => {
  const H = {Origin: baseURL!}, title = 'TEST Kitchen ' + Date.now();
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `side-${randomUUID()}@example.test`, password: 'Fictional-password-123'});
  const made = await page.request.post('/api/scopes', {headers: H, data: {title, client: 'Priya', deliverables: '', items: [{id: 'a', title: 'New kitchen cabinets', qty: 1, unit: '', price: 90000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 90000, currency: 'INR', revisions: 1, due: '', notes: ''}});
  const {project_id, token} = (await made.json()).scope;

  // Before anyone has agreed to anything: two photos of the first day, and one private note.
  await page.goto('/?project=' + project_id);
  const kept = page.getByTestId('kept'), points = page.getByTestId('points');
  await expect(kept).toContainText('Nothing kept yet');
  await kept.locator('input[type=file]').setInputFiles([{name: 'wall.png', mimeType: 'image/png', buffer: await picture(page, 'Wall')}, {name: 'floor.png', mimeType: 'image/png', buffer: await picture(page, 'Floor')}, {name: 'sound.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3 not a picture')}]);
  const form = page.getByTestId('keep-form');
  await expect(form.getByRole('alert')).toContainText('“sound.mp3” is not a photo or a PDF');
  await expect(form.locator('img')).toHaveCount(2);
  await form.getByLabel('Name it').fill('Kitchen before the work');
  await form.getByLabel('Anything to add? (optional)').fill('The crack under the window was already there');
  await shot(page, 'owner-form');
  await form.getByRole('button', {name: 'Keep it on the record'}).click();
  await expect(form).toHaveCount(0);
  await expect(kept.locator('li img')).toHaveCount(2);
  await kept.getByRole('button', {name: 'Write down what was said'}).click();
  await form.getByLabel('Name it').fill('Call about the tiles');
  await form.getByLabel('What was said?').fill('She may cancel the tiles.');
  await form.getByLabel('Let Priya see it and answer').uncheck();
  await form.getByRole('button', {name: 'Keep it on the record'}).click();
  await expect(kept.getByText('Only you see this')).toBeVisible();

  // A question with other answers the owner can live with.
  await points.getByRole('button', {name: 'Ask Priya something'}).click();
  const ask = page.getByTestId('ask-form');
  await ask.getByLabel('What is it about?').fill('Handles');
  await ask.getByLabel('What do you want to ask or suggest?').fill('Steel handles cost more than the ones in the price. Is that all right?');
  await ask.getByLabel('Your price (INR, optional)').fill('4000');
  await ask.getByLabel('Other answers you can live with').fill('Keep the plain handles');
  await ask.getByRole('button', {name: 'Send to Priya'}).click();
  await expect(points.getByText('Waiting for Priya')).toBeVisible();
  await shot(page, 'owner-pending');

  const phone = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), theirs = await phone.newPage();
  await theirs.goto('/review/' + token);
  const theirPoints = theirs.getByTestId('points-here'), theirKept = theirs.getByTestId('kept-here');
  await expect(theirPoints).toContainText('Your turn');
  await expect(theirKept.locator('img')).toHaveCount(2);
  await expect(theirKept).toContainText('Kept privately: 1.');
  await expect(theirs.getByText('may cancel the tiles')).toHaveCount(0);
  await shot(theirs, 'client-first');
  await theirPoints.getByRole('button', {name: 'Suggest something else'}).click();
  await theirPoints.getByLabel('Your name').fill('Priya Nair');
  await theirPoints.getByLabel('Your price (INR)').fill('3000');
  await theirPoints.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(theirPoints).toContainText('Waiting for their answer');
  await theirKept.getByLabel('Your name').fill('Priya Nair');
  await theirKept.getByRole('button', {name: 'Yes, that is right'}).click();
  await expect(theirKept).toContainText('Priya Nair said on');
  const wide = await theirs.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);

  // The owner meets them in the middle, they agree, and the version is approved.
  await page.reload();
  await expect(kept).toContainText('Priya Nair said on');
  await points.getByRole('button', {name: 'Meet at ₹3,500.00'}).click();
  await expect(points.getByText('Waiting for Priya')).toBeVisible();
  await theirs.reload();
  await theirPoints.getByRole('button', {name: 'Agree to ₹3,500.00'}).click();
  await expect(theirPoints).toContainText('You both said yes');
  const {scope} = await (await phone.request.get('/api/review/' + token)).json();
  expect((await phone.request.post('/api/review/' + token, {headers: H, data: {decision: 'approved', signer: 'Priya Nair', comment: '', version: 1, acknowledged: true, content_sha256: createHash('sha256').update(JSON.stringify(scope.content)).digest('hex')}})).status()).toBe(200);

  // Settled words are not a change yet: the owner sends one, with the figure in sight, and one press confirms it.
  await page.reload();
  await points.getByRole('button', {name: 'Send it as a change'}).click();
  await expect(points.getByLabel('Price change (INR)')).toHaveValue('3500');
  await shot(page, 'owner-settled');
  await points.getByRole('button', {name: 'Send the change'}).click();
  await expect(points.getByText(/^On change CO-\d+$/)).toBeVisible();
  await theirs.reload();
  await shot(theirs, 'client-change');
  await theirs.locator('.change-order').getByRole('button', {name: /^Approve for/}).click();
  await expect(theirs.locator('.agreement-grid')).toContainText('₹93,500.00');
  await phone.close();
});

test('private notes on this device move onto a signed record, and anyone can check a photo against it', async ({page, baseURL}) => {
  const H = {Origin: baseURL!};
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `move-${randomUUID()}@example.test`, password: 'Fictional-password-123'});
  const made = await page.request.post('/api/scopes', {headers: H, data: {title: 'TEST Flat 4B', client: 'The landlord', deliverables: '', items: [{id: 'a', title: 'Eleven months of rent', qty: 1, unit: '', price: 20000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 20000, currency: 'INR', revisions: 0, due: '', notes: ''}});
  const {project_id} = (await made.json()).scope, wall = await picture(page, 'Wall');
  await page.goto('/vault');
  await page.getByRole('button', {name: 'Add a deal'}).click();
  await page.getByLabel('Deal title').fill('Flat 4B');
  await page.getByLabel('Counterparty name').fill('The landlord');
  await page.getByRole('button', {name: 'Save deal'}).click();
  await page.getByRole('button', {name: '+ Add Proof'}).click();
  await page.getByLabel('Evidence type').selectOption('photo-baseline');
  await page.getByLabel('Evidence title').fill('Wall on the first day');
  await page.getByLabel('What happened / factual record').fill('The crack was already there.');
  await page.locator('input[type=file]').setInputFiles([{name: 'wall.png', mimeType: 'image/png', buffer: wall}, {name: 'call.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3 a fictional call')}]);
  await page.getByRole('button', {name: 'Save to timeline'}).click();
  await expect(page.getByRole('heading', {name: 'Wall on the first day'})).toBeVisible();

  await page.getByRole('button', {name: 'Put this on a signed record'}).click();
  await expect(page.getByLabel('Which agreement?')).toHaveValue(project_id);
  await expect(page.getByLabel('Which agreement?').locator('option:checked')).toHaveText('TEST Flat 4B · The landlord');
  await shot(page, 'vault-move');
  await page.getByRole('button', {name: 'Put 2 on the record'}).click();
  await expect(page.getByText('These notes are on the signed record.')).toBeVisible();
  const side = await (await page.request.get(`/api/scopes/${project_id}/side`)).json();
  expect(side.items).toHaveLength(2);
  expect(side.items[1].files).toHaveLength(1);
  expect(side.items[1].shown).toBeNull(); // private unless you say otherwise
  expect(side.items[1].note).toContain(createHash('sha256').update('ID3 a fictional call').digest('hex'));

  // The downloaded record and the photo on the phone match, checked in the browser.
  const record = await (await page.request.get(`/api/scopes/${project_id}/record`)).body();
  await page.goto('/verify');
  await page.getByLabel('Record file').setInputFiles({name: 'record.json', mimeType: 'application/json', buffer: record});
  await expect(page.getByText('This copy is genuine and complete')).toBeVisible();
  const ask = page.getByLabel('Is this photo or file on the record?');
  await ask.setInputFiles({name: 'wall.png', mimeType: 'image/png', buffer: wall});
  await expect(page.locator('[data-kept=original]')).toContainText('Wall on the first day');
  await ask.setInputFiles({name: 'other.png', mimeType: 'image/png', buffer: await picture(page, 'Another wall')});
  await expect(page.locator('[data-kept=none]')).toContainText('is not on this record');
  await shot(page, 'verify-photo');
});
