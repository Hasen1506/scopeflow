import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {signInApi} from './session';

// The app outside India: the first page, prices, the owner's own settings, and a client who reads German.
test('the first page and the plans start in the visitor’s money', async ({browser}) => {
  for (const [locale, timezoneId, mark, sample, plan] of [['en-US', 'Europe/Berlin', '€', '€2,400.00', '$5'], ['en-IN', 'Asia/Kolkata', '₹', '₹1,20,000.00', '₹299'], ['en-GB', 'Europe/London', '£', '£2,400.00', '$5']]) {
    const cx = await browser.newContext({locale, timezoneId}), page = await cx.newPage();
    await page.goto('/');
    await expect(page.locator('.lp-sheet')).toContainText(sample);
    await expect(page.getByLabel('Currency').locator('option:checked')).toHaveText(mark);
    await page.goto('/plans');
    await expect(page.locator('[data-plan="pro"]')).toContainText(plan);
    await cx.close();
  }
});

test('a designer in Berlin sets up, and her client reads, agrees, sees a change and pays in German', async ({browser, baseURL}) => {
  const H = {Origin: baseURL!}, cx = await browser.newContext({locale: 'en-US', timezoneId: 'Europe/Berlin'}), page = await cx.newPage();
  await signInApi(cx.request, baseURL!, {name: 'Ana', email: `ana-${randomUUID()}@example.test`});
  await page.goto('/onboarding');
  await page.getByRole('button', {name: 'Next'}).click();
  await expect(page.getByLabel('Country')).toHaveValue('DE');
  await expect(page.getByText(/UPI|GSTIN|Udyam/)).toHaveCount(0);
  const saved = await cx.request.post('/api/profile/onboarding', {headers: H, data: {country: 'DE', mode: 'freelancer', timezone: 'Europe/Berlin', currency: 'EUR', business_name: 'Ana Studio', payment_details: 'IBAN DE89 3704 0044 0532 0130 00\npaypal.me/anaberlin'}});
  expect(saved.status(), await saved.text()).toBe(200);
  await page.goto('/account');
  await expect(page.getByText('Your PayPal link becomes a pay button on your client’s page.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/UPI|Udyam|GSTIN/);

  const made = await cx.request.post('/api/scopes', {headers: H, data: {title: 'Website für Bäckerei Weber', client: 'Jonas Weber', deliverables: '', items: [{id: 'a', title: '5 Seiten', qty: 1, unit: '', price: 4800, acceptance: ''}], client_inputs: [], exclusions: '', fee: 4800, currency: 'EUR', tax_pct: 19, deposit_pct: 40, revisions: 2, due: '2027-03-01', notes: '', language: 'de'}});
  const {project_id, token} = (await made.json()).scope;
  // The client's own browser is English; the owner chose German for them.
  const theirs = await (await browser.newContext({locale: 'en-US'})).newPage();
  await theirs.goto('/review/' + token);
  await expect(theirs.getByText('Steuer (19 %)')).toBeVisible();
  await expect(theirs.getByRole('navigation', {name: 'Hilfe und Rechtliches'})).toBeVisible();
  await theirs.getByRole('checkbox').check();
  await theirs.getByRole('button', {name: 'Dieser Vereinbarung zustimmen'}).click();
  await expect(theirs.getByText('Etwas fehlt', {exact: false}).or(theirs.getByRole('alert')).first()).toBeVisible();
  await theirs.getByLabel('Ihr Name').fill('Jonas Weber');
  await theirs.getByRole('button', {name: 'Dieser Vereinbarung zustimmen'}).click();
  await expect(theirs.getByTestId('approval-success')).toContainText('Zugestimmt');
  await expect(theirs.getByTestId('pay-link')).toHaveAttribute('href', 'https://paypal.me/anaberlin/2284.80EUR');
  await cx.request.post(`/api/scopes/${project_id}/ledger`, {headers: H, data: {kind: 'change_order', baseline_version: 1, request_id: randomUUID(), payload: {title: 'Bestellformular', reason: '', request_quote: '', add_items: [{id: 'c', title: 'Formular', qty: 1, unit: '', price: 480, acceptance: ''}], remove_item_ids: [], fee_delta: 480, days_delta: 2, revisions_delta: 0}}});
  await theirs.reload();
  await theirs.getByRole('button', {name: 'Für €571.20 zustimmen'}).click();
  await expect(theirs.getByText('CO-1 zugestimmt: Jonas Weber')).toBeVisible();
  // Nothing on the page is left in English, apart from names and the language list.
  const text = (await theirs.locator('main').innerText()).replace(/ContractLock/g, '');
  expect(text.match(/\b(the|your|approved|change order|payment|with|and)\b/gi) ?? []).toEqual([]);
});
