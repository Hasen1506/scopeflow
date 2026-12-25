import {test, expect} from '@playwright/test';

// Checking a deal is one flow: quote, terms, account, link. The page used to jump into the full editor on another
// address (/?guided=1), with no way back and the deal left behind.
test('a deal goes from the quote to the link on one page, keeps what was typed, and can visit the editor and come back', async ({page, browser, baseURL}) => {
  await page.goto('/hub');
  const get = page.getByRole('button', {name: 'Create a free account to get the link'});
  // Nothing filled in: the page says what is missing and stays.
  await get.click();
  await expect(page).toHaveURL(/\/hub$/);
  await expect(page.locator('.deal-form [aria-invalid=true]').first()).toBeFocused();
  await page.getByLabel('The quote or message you were given').fill('Catering for 300 guests, Rs. 2,40,000. Extra plates charged at actuals.');
  await page.getByLabel('What is it for?').fill('Reception catering');
  await page.locator('.deal-form input[autocomplete=off]').first().fill('Saffron Kitchen');
  await expect(page.locator('.money-field input')).toHaveValue('240000');
  await page.getByLabel('Advance %').fill('25');
  await page.getByRole('button', {name: 'Add all'}).click();
  const terms = await page.locator('.pick-row input:checked').count();
  expect(terms).toBeGreaterThan(0);
  // What is typed is already the agreement beside it.
  const paper = page.locator('.deal-side .paper');
  await expect(paper).toContainText('Reception catering'); await expect(paper).toContainText('Saffron Kitchen'); await expect(paper).toContainText('2,40,000');

  // An account in the middle does not lose the deal.
  await get.click();
  await expect(page).toHaveURL(/\/auth\/sign-up/);
  await page.getByLabel('Your name').fill('Flow Owner');
  await page.getByLabel('Email').fill(`flow-${Date.now()}@example.test`);
  await page.getByLabel('Password', {exact: true}).fill('Fictional-password-123');
  await page.getByRole('button', {name: 'Create account'}).click();
  const kept = async () => {
    await expect(page).toHaveURL(/\/hub$/);
    await expect(page.getByLabel('What is it for?')).toHaveValue('Reception catering');
    await expect(page.locator('.money-field input')).toHaveValue('240000');
    await expect(page.locator('.pick-row input:checked')).toHaveCount(terms);
  };
  await kept();

  // The full editor is a visit, with the way back in sight.
  await page.getByRole('button', {name: 'Open in the full editor'}).click();
  await expect(page.getByLabel('Event / Vendor agreement').or(page.getByLabel('Project name'))).toHaveValue('Reception catering');
  await page.getByRole('link', {name: 'Back to the deal'}).click();
  await kept();

  // The link appears where the person is, and it is the same agreement.
  await page.getByRole('button', {name: 'Get the link to send'}).click();
  await expect(page.getByRole('heading', {name: 'Ready to send'})).toBeVisible();
  await expect(page).toHaveURL(/\/hub$/);
  const link = await page.getByLabel('Link to send').inputValue();
  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByRole('heading', {name: 'Reception catering'}).first()).toBeVisible();
  await other.context().close();

  // One deal, one project: the visit to the editor left no second copy behind.
  await page.getByRole('link', {name: 'Open the project'}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Reception catering'})).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.project-row')).toHaveCount(1);
  const saved = await (await page.request.get('/api/scopes', {headers: {Origin: baseURL!}})).json();
  expect(saved.scopes).toHaveLength(1);
});
