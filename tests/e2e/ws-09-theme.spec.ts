import {test, expect, type Locator, type Page} from '@playwright/test';
import {OLD_LOOK} from './old-look';

test.use({storageState: OLD_LOOK});

// WS-09 L9 / LT-18 / SF-21 in a real browser: pick any of the four looks, light or dark, in the header's Look menu; the
// choice survives a reload and follows the account to a browser with nothing stored; the client page
// keeps the default look whatever this browser stored. Own fictional owner; localhost only.
// @covers L9 LT-18 SF-21

const OWNER = {name: 'WS09 Theme', email: `ws09-theme-${Date.now()}@example.test`, password: 'Fictional-password-123'};
const scope = {title: 'TEST WS-09 theme scope', client: 'Nilgiri Tea', deliverables: '', items: [{id: 'i1', title: 'Label design', qty: 1, unit: '', price: 1000, acceptance: 'Print-ready files'}], client_inputs: [], exclusions: 'Printing', fee: 1000, currency: 'INR', revisions: 2, due: '2026-12-15', notes: ''};

async function signUp(page: Page) {
  await page.goto('/auth/sign-up?return_to=%2F');
  await page.getByLabel('Your name').fill(OWNER.name);
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', {exact: true}).fill(OWNER.password);
  await page.getByRole('button', {name: 'Create account'}).click();
  await expect(page.getByRole('button', {name: 'Sign out'})).toBeVisible();
}
const html = (page: Page) => page.locator('html');
const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('ws-09: four looks in light and dark, kept with the account; the client page always keeps the default', async ({page, browser, baseURL}) => {
  await signUp(page);
  // Default: Etched, dark.
  await expect(html(page)).toHaveAttribute('data-theme', 'a');
  await expect(html(page)).toHaveAttribute('data-scheme', 'dark');
  expect(await bodyBg(page)).toBe('rgb(15, 29, 85)');

  // The menu stays open, so looks can be compared; the current look and mode are marked.
  const open = async () => { await page.getByRole('button', {name: 'Look', exact: true}).click(); return page.getByRole('menu'); };
  const look = (menu: Locator, name: string) => menu.getByRole('menuitemradio', {name: new RegExp('^' + name)});
  const headingFont = () => page.evaluate(() => getComputedStyle(document.querySelector('h1')!).fontFamily);
  let menu = await open();
  await expect(menu.getByRole('menuitemradio')).toHaveCount(8);
  await expect(look(menu, 'Etched')).toHaveAttribute('aria-checked', 'true');
  await expect(look(menu, 'Dark')).toHaveAttribute('aria-checked', 'true');
  await look(menu, 'Light').click();
  expect(await bodyBg(page)).toBe('rgb(31, 63, 168)');
  const serif = await headingFont();
  for (const [name, id, light, dark] of [['Original', 'b', 'rgb(244, 238, 225)', 'rgb(17, 21, 42)'], ['Plain', 'c', 'rgb(240, 240, 238)', 'rgb(16, 17, 20)'], ['Ledger', 'd', 'rgb(230, 238, 224)', 'rgb(11, 21, 16)']]) {
    await look(menu, name).click();
    await expect(html(page)).toHaveAttribute('data-theme', id);
    await expect(look(menu, name)).toHaveAttribute('aria-checked', 'true');
    expect(await bodyBg(page)).toBe(light);
    if (id === 'c') expect(await headingFont()).not.toBe(serif);
    await look(menu, 'Dark').click();
    expect(await bodyBg(page)).toBe(dark);
    await look(menu, 'Light').click();
  }
  await expect.poll(async () => (await (await page.request.get('/api/theme')).json())).toMatchObject({signedIn: true, theme: 'd', mode: 'light'});
  await page.keyboard.press('Escape');

  // Reload keeps it (no flash: the attributes are set before first paint).
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'd');
  await expect(html(page)).toHaveAttribute('data-scheme', 'light');

  // A browser with nothing stored gets the account's choice once signed in.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(html(page)).toHaveAttribute('data-theme', 'd', {timeout: 10_000});
  await expect(html(page)).toHaveAttribute('data-mode', 'light');

  // "Device" follows the emulated scheme.
  menu = await open();
  await look(menu, 'Device').click();
  await expect(html(page)).toHaveAttribute('data-mode', 'system');
  await page.emulateMedia({colorScheme: 'light'});
  await expect(html(page)).toHaveAttribute('data-scheme', 'light');
  await page.emulateMedia({colorScheme: 'dark'});
  await expect(html(page)).toHaveAttribute('data-scheme', 'dark');
  await page.keyboard.press('Escape');

  // Invalid preferences are refused with field messages.
  const refused = await page.request.put('/api/theme', {headers: {Origin: baseURL!}, data: {theme: 'z', mode: 'dim'}});
  expect(refused.status()).toBe(400);

  // Client page: always the default look, whatever this browser stored or the device prefers.
  const made = (await (await page.request.post('/api/scopes', {headers: {Origin: baseURL!}, data: scope})).json()).scope;
  for (const colorScheme of ['dark', 'light'] as const) {
    const client = await browser.newContext({colorScheme});
    await client.addInitScript(() => { try { localStorage.setItem('termslock:mode', 'light'); localStorage.setItem('termslock:theme', 'b'); } catch { /* none */ } });
    const cpage = await client.newPage();
    await cpage.goto('/review/' + made.token);
    await expect(cpage.locator('html')).toHaveAttribute('data-theme', 'a');
    await expect(cpage.locator('html')).toHaveAttribute('data-scheme', 'dark');
    await client.close();
  }
});
