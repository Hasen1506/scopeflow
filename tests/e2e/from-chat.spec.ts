import {expect, test} from '@playwright/test';
import {signInApi} from './session';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// Start from the conversation: paste it, see what was found and where, and go on in the editor.
const CHAT = `[12/10/26, 10:21:05 AM] Priya Nair: Hi! We need a 5 page website and a logo for our cafe
[12/10/26, 10:24:00 AM] Arun: It will be ₹60,000 total, 50% advance and balance on delivery
[12/10/26, 10:30:00 AM] Priya Nair: Bit high, can you do 45k?
[12/10/26, 10:31:00 AM] Arun: 50k final. 2 rounds of changes included. Hosting is not included
[12/10/26, 10:35:00 AM] Priya Nair: Ok done
[13/10/26, 09:00:00 AM] Priya Nair: can you also just add an online order form?`;

test('signed out: a pasted chat fills the sheet, then the editor, and nothing is sent', async ({page}) => {
  const sent: string[] = [];
  page.on('request', r => { if (r.method() !== 'GET') sent.push((r.postData() ?? '').slice(0, 5000)); });
  await page.goto('/');
  await page.getByRole('button', {name: 'Paste a chat'}).click();
  const open = page.getByRole('button', {name: 'Open the draft'});
  await expect(open).toBeDisabled();
  await page.getByLabel('Your WhatsApp chat, email or notes').fill(CHAT);
  const sheet = page.getByRole('group', {name: 'Your agreement so far'});
  await expect(sheet).toContainText('Priya Nair'); await expect(sheet).toContainText('₹50,000');
  await expect(page.getByText('Not in the chat: Delivery date.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({hasText: 'online order form'})).toBeVisible();
  // Whoever pasted it can say the other person is the client.
  await page.getByRole('radio', {name: 'Arun'}).check();
  await expect(sheet).toContainText('Prepared for Arun');
  await page.getByRole('radio', {name: 'Priya Nair'}).check();
  await open.click();
  await expect(page.getByLabel('Project name')).toHaveValue('5 page website and logo');
  await expect(page.locator('#scope-client-input')).toHaveValue('Priya Nair');
  await expect(page.getByText('Filled in from your chat.')).toBeVisible();
  expect(sent.join('\n')).not.toContain('5 page website');
});

test('signed in: the same start inside the workspace shows each line’s source, and the last client’s email does not carry over', async ({page, baseURL}) => {
  await signInApi(page.request, baseURL!, {email: `chat-${Date.now()}@example.test`});
  await page.goto('/');
  await page.getByRole('button', {name: 'Paste the chat with your client'}).click();
  const dialog = page.getByRole('dialog', {name: 'Start a scope'});
  await dialog.getByLabel('Your WhatsApp chat, email or notes').fill(CHAT);
  await expect(dialog.locator('dd').filter({hasText: '₹50,000'})).toContainText('Arun: 50k final. 2 rounds of changes included.');
  await dialog.getByRole('button', {name: 'Open the draft'}).click();
  await page.getByRole('textbox', {name: /Client email/}).fill('priya@example.test');
  await page.getByRole('button', {name: 'Save & create review link'}).click();
  await expect(page.getByRole('heading', {level: 1, name: '5 page website and logo'})).toBeVisible();
  await page.getByRole('button', {name: 'Start from a chat'}).first().click();
  await dialog.getByLabel('Your WhatsApp chat, email or notes').fill('Ravi: need 3 posters\nMe: ₹9,000\nRavi: ok');
  await dialog.getByRole('button', {name: 'Open the draft'}).click();
  await expect(page.locator('#scope-client-input')).toHaveValue('Ravi');
  await expect(page.getByRole('textbox', {name: /Client email/})).toHaveValue('');
});
