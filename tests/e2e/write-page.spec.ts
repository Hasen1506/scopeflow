import {readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {LOOK_STRINGS} from '../../lib/i18n/look-strings';
import {WORK, SAID} from '../../lib/i18n/work-strings';
import * as AR from '../../lib/i18n/ar-work';
import '../../lib/i18n/ar-app';
import {ack} from '../support/local.mjs';
import {sayText, sayWork, type WorkKey} from '../../lib/i18n/work';

// In the new look an agreement is written on the page the other side will see (docs/new-look.md, NL-53 onwards):
// tap a line and only that line opens, beside one question at a time. Fictional data only.
const require = createRequire(import.meta.url);
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const ask = (page: Page) => page.locator('#ask-h'), box = (page: Page) => page.locator('[aria-labelledby="ask-h"] :is(input,textarea)').first();
const sheet = (page: Page) => page.locator('.paper'), press = (page: Page, name: string) => page.getByRole('button', {name, exact: true}).click();
const change = (page: Page, what: string) => page.getByRole('button', {name: 'Change: ' + what, exact: true});
const saved = async (page: Page) => { await expect(page).toHaveURL(/project=/); const id = new URL(page.url()).searchParams.get('project')!, r = await (await page.request.get('/api/scopes')).json(); const all = r.scopes ?? r.projects ?? r; return all.filter((s: {project_id: string}) => s.project_id === id).sort((a: {version: number}, b: {version: number}) => b.version - a.version)[0]; };

async function writer(page: Page, baseURL: string, {pays = false, lang = 'en' as 'en' | 'hi' | 'ta' | 'ar', mode = 'light'} = {}) {
  await signInApi(page.request, baseURL, {name: 'Asha', email: `page-${randomUUID()}@example.test`});
  await page.request.put('/api/theme', {headers: {Origin: baseURL}, data: {theme: 'e', mode}});
  await page.addInitScript(l => localStorage.setItem('scopeflow:client-lang', l), lang);
  await page.goto('/?new=1');
  if (pays) await page.getByRole('radio', {name: LOOK_STRINGS[lang].iPay}).check();
  await press(page, LOOK_STRINGS[lang].write);
  await expect(ask(page)).toBeVisible();
}
async function basics(page: Page, title = 'TEST Poster design', client = 'Kaveri Foods', work = 'Poster design\nTwo print sizes', fee = '40,000') {
  for (const answer of [title, client, work, fee]) { const q = await ask(page).innerText(); await box(page).fill(answer); await page.getByRole('button', {name: 'Next', exact: true}).click(); await expect(ask(page)).not.toHaveText(q); }
}

test('the page is filled in by answering one question at a time, and is saved as it reads', async ({page, baseURL}) => {
  await writer(page, baseURL!);
  await expect(ask(page)).toHaveText('What is this about?');
  await expect(box(page)).toBeFocused();
  await expect(page.getByText('Still missing: a name, who it is with, what the work is.')).toBeVisible();
  await expect(page.locator('main form, main [data-scope-field]')).toHaveCount(0);
  // Every answer is on their page while it is typed, and Enter is enough.
  await box(page).pressSequentially('TEST Poster design'); await expect(sheet(page)).toContainText('TEST Poster design');
  await page.keyboard.press('Enter');
  await expect(ask(page)).toHaveText('Who is it for?'); await expect(box(page)).toBeFocused();
  await box(page).fill('Kaveri Foods'); await page.keyboard.press('Enter');
  await box(page).fill('- Poster design\n- Two print sizes'); await press(page, 'Next');
  await expect(sheet(page).getByRole('button', {name: /^Change: (Poster design|Two print sizes)$/})).toHaveCount(2);
  // A price as people write it. What is not a number is said, not guessed.
  await expect(ask(page)).toHaveText('How much in all?');
  await box(page).fill('forty'); await press(page, 'Next');
  await expect(page.getByRole('alert').filter({hasText: 'Write it as a number'})).toBeVisible(); await expect(ask(page)).toHaveText('How much in all?');
  await box(page).fill('1.5 lakh'); await expect(sheet(page)).toContainText('150,000.00'); await press(page, 'Next');
  await box(page).fill(day(30)); await press(page, 'Next');
  await expect(ask(page)).toHaveText('When do they pay you?'); await press(page, 'Half now, half when it is done');
  await expect(sheet(page)).toContainText('The rest when the work is done.'); await expect(sheet(page)).toContainText('75,000.00');
  await expect(ask(page)).toHaveText('How will you both know it is done?'); await press(page, 'When they say so in writing');
  await expect(ask(page)).toHaveText('How many rounds of changes are included?'); await press(page, '2');
  // A step back undoes the answer as well as the question.
  await expect(ask(page)).toHaveText('What happens if one of you calls it off?');
  await press(page, 'Back to the question before'); await expect(ask(page)).toHaveText('How many rounds of changes are included?'); await press(page, '3');
  // Words of one's own are an answer, whatever they say; taking them back brings the question again.
  await box(page).fill('We talk first'); await press(page, 'Next'); await expect(ask(page)).not.toHaveText('What happens if one of you calls it off?'); await expect(sheet(page)).toContainText('We talk first');
  await press(page, 'Back to the question before'); await expect(sheet(page)).not.toContainText('We talk first');
  await press(page, 'Work done is paid for, the rest goes back'); await expect(sheet(page)).toContainText('If either side cancels');
  for (let n = 0; n < 6 && !(await ask(page).innerText()).startsWith('That is'); n++) await page.locator('[aria-labelledby="ask-h"]').getByRole('button', {name: /^(Nothing to add|Nothing|Not needed|Skip)$/}).first().click();
  await expect(ask(page)).toHaveText('That is everything'); await expect(page.getByText('Nothing is missing.')).toBeVisible();
  await press(page, 'Save and make the link');
  const s = await saved(page);
  expect(s.content).toMatchObject({title: 'TEST Poster design', client: 'Kaveri Foods', fee: 150000, due: day(30), deposit_pct: 50, payment_terms: 'The rest when the work is done.', revisions: 3});
  expect(s.content.items.map((i: {title: string; acceptance: string}) => [i.title, i.acceptance])).toEqual([['Poster design', 'Accepted in writing'], ['Two print sizes', 'Accepted in writing']]);
  // What the client opens reads the same, and has nothing to tap.
  await page.goto('/review/' + s.token);
  await expect(sheet(page)).toContainText('Two print sizes'); await expect(sheet(page).getByRole('button')).toHaveCount(0);
});

test('tapping a line opens only that line, each line is there once, and the keyboard gets out again', async ({page, baseURL}) => {
  await writer(page, baseURL!, {pays: true}); await basics(page);
  // Every line keeps its own place: a page with each answer changed still shows each line once.
  await box(page).fill(day(20)); await press(page, 'Next'); await press(page, 'Half now, half when it is done');
  await expect(sheet(page).getByText('You are the one paying.', {exact: false})).toHaveCount(1); await expect(sheet(page).getByText('Target delivery')).toHaveCount(1); await expect(sheet(page).getByText(/^Deposit on signature/)).toHaveCount(1);
  await change(page, 'Price').click();
  const price = page.locator('[data-scope-field=fee]'); await expect(price).toBeFocused();
  await expect(page.locator('main [role=group][data-line]')).toHaveCount(1);
  await price.fill('50000'); await page.keyboard.press('Enter');
  await expect(change(page, 'Price')).toBeFocused(); await expect(sheet(page)).toContainText('50,000.00');
  await page.keyboard.press('Enter'); await expect(price).toBeFocused(); await page.keyboard.press('Escape'); await expect(change(page, 'Price')).toBeFocused();
  // Opening another line closes this one, and nothing typed is lost.
  await change(page, 'Name').click(); await page.locator('[data-scope-field=title]').fill('TEST Poster set');
  await change(page, 'Poster design').click(); await expect(page.locator('[data-scope-field=title]')).toHaveCount(0); await expect(page.getByRole('heading', {level: 1, name: 'TEST Poster set'})).toBeVisible();
  await page.getByLabel('Done when').fill('Printed'); await press(page, 'Done'); await expect(sheet(page)).toContainText('Done when: Printed');
  // A line of work is added, one is taken out, and an empty one is not kept.
  await press(page, 'Add another line of work'); await expect(page.getByLabel('What', {exact: true})).toBeFocused(); await page.keyboard.press('Escape');
  await expect(sheet(page).locator('.deliverable')).toHaveCount(2);
  await press(page, 'Add another line of work'); await page.keyboard.type('Delivery to the shop'); await page.keyboard.press('Enter'); await expect(sheet(page).locator('.deliverable')).toHaveCount(3);
  await change(page, 'Two print sizes').click(); await press(page, 'Take this line out'); await expect(sheet(page).locator('.deliverable')).toHaveCount(2); await expect(sheet(page)).not.toContainText('Two print sizes');
  await change(page, 'Advance').click(); await press(page, 'Take this line out'); await expect(sheet(page)).not.toContainText('Deposit on signature');
});

test('extras are added only when wanted, and the whole form is one tap away with the same words', async ({page, baseURL}) => {
  await writer(page, baseURL!); await basics(page);
  const add = page.getByRole('group', {name: 'Add a line'});
  await expect(add.getByRole('button')).toHaveText(['Advance', 'Instalments', 'Tax', 'Date', 'What is not included', 'Other terms', 'More']);
  await add.getByRole('button', {name: 'What is not included'}).click(); await page.keyboard.type('Printing'); await press(page, 'Done');
  await expect(sheet(page)).toContainText('Printing'); await expect(add.getByRole('button', {name: 'What is not included'})).toHaveCount(0);
  await add.getByRole('button', {name: 'More'}).click(); await add.getByRole('button', {name: 'What you need from them'}).click();
  await expect(page.locator('main [role=group][data-line=inputs] :is(input,textarea,button)').first()).toBeFocused();
  await press(page, 'Show all details');
  await expect(page.locator('[data-scope-field=title]')).toHaveValue('TEST Poster design'); await expect(page.locator('[data-scope-field=exclusions]')).toHaveValue('Printing');
  await page.locator('[data-scope-field=title]').fill('TEST Poster set');
  await press(page, 'Back to the page'); await expect(sheet(page)).toContainText('TEST Poster set');
});

test('saving too early goes to what is missing; a price of nothing is asked about once', async ({page, baseURL}) => {
  await writer(page, baseURL!);
  const save = page.getByRole('button', {name: 'Save and make the link'});
  await save.click();
  await expect(box(page)).toBeFocused(); await expect(box(page)).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByRole('alert').filter({hasText: 'Write at least 3 letters.'})).toBeVisible();
  for (const x of ['TEST Garden help', 'Mira', 'Watering for a week']) { await box(page).fill(x); await press(page, 'Next'); }
  await press(page, 'No money changes hands');
  await expect(page.locator('[aria-labelledby="ask-h"] input[type=date]')).toBeVisible();
  // One-letter work is refused at the line it is on.
  await press(page, 'Add another line of work'); await page.keyboard.type('x'); await page.keyboard.press('Enter'); await save.click();
  await expect(page.getByLabel('What', {exact: true})).toHaveValue('x'); await expect(page.getByLabel('What', {exact: true})).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('What', {exact: true}).fill('Weeding'); await save.click();
  expect((await saved(page)).content).toMatchObject({fee: 0, items: [{title: 'Watering for a week'}, {title: 'Weeding'}]});
});

test('an agreement that is out is changed on the same page, and the one they agreed to stands until then', async ({page, baseURL}) => {
  await writer(page, baseURL!); await basics(page); await press(page, 'Save and make the link');
  const one = await saved(page);
  await page.goto(`/?project=${one.project_id}&tab=agreement`);
  // It opens where the sheet is, and closing it puts the sheet back.
  await press(page, 'Revise the scope'); await expect(ask(page)).toBeFocused(); await press(page, 'Close'); await expect(page.getByRole('button', {name: 'Revise the scope'})).toBeFocused(); await expect(sheet(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(ask(page)).toHaveText('Tap a line to change it'); await expect(sheet(page)).toHaveCount(1);
  await change(page, 'Price').click(); await page.locator('[data-scope-field=fee]').fill('45000'); await page.keyboard.press('Enter');
  await press(page, 'Save new version');
  await expect.poll(async () => { const s = await saved(page); return [s.version, s.content.fee]; }).toEqual([2, 45000]);
});

test('“Change the text” on Today opens the page for writing, and opening an agreement asks for it once', async ({page, baseURL}) => {
  await writer(page, baseURL!); await basics(page); await press(page, 'Save and make the link');
  const one = await saved(page);
  expect((await page.request.post('/api/review/' + one.token, {headers: {Origin: baseURL!}, data: await ack(baseURL!, one.token, {decision: 'changes_requested', signer: 'Kavya N', comment: 'Make it 60, not 50', version: 1})})).status()).toBe(200);
  await page.goto('/'); await expect(page.getByText(/Make it 60, not 50/).first()).toBeVisible();
  // The page writes ?project= into the address itself. That was taken for a link someone followed: the agreement was opened again, and what was being changed was closed.
  const reads: string[] = []; page.on('request', r => { if (r.method() === 'GET' && new URL(r.url()).pathname === '/api/scopes/' + one.project_id) reads.push(r.url()); });
  await press(page, 'Change the text');
  await expect(page).toHaveURL(new RegExp('project=' + one.project_id)); await expect(page.getByRole('heading', {level: 1})).toHaveText('TEST Poster design');
  await page.waitForLoadState('networkidle');
  await expect(ask(page)).toBeVisible(); expect(reads).toHaveLength(1);
});

test('someone without an account writes the page first, and it is there after they sign in', async ({page, baseURL}) => {
  await page.request.put('/api/theme', {headers: {Origin: baseURL!}, data: {theme: 'e', mode: 'light'}});
  await page.addInitScript(() => localStorage.setItem('termslock:theme', 'e'));
  await page.goto('/');
  // The front page's own three boxes are answers already given, so none of them is asked again.
  await page.getByLabel('Who is it for?').fill('Kaveri Foods'); await page.getByLabel('What will you do?').fill('TEST Poster design'); await page.locator('.money-field input').fill('40000'); await page.locator('.lp-form button[type=submit]').click();
  await expect(ask(page)).toHaveText('When should it be done?'); await box(page).fill(day(20)); await press(page, 'Next');
  const link = page.getByRole('link', {name: 'Create a free account to get the link'});
  await expect(link).toHaveAttribute('href', /sign-up\?return_to=/);
  await expect(page.getByRole('button', {name: 'Save and make the link'})).toHaveCount(0);
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `page-${randomUUID()}@example.test`});
  await page.goto('/?draft=1');
  await expect(sheet(page)).toContainText('TEST Poster design'); await expect(sheet(page)).toContainText('40,000.00');
});

for (const lang of ['hi', 'ta', 'ar'] as const) test(`${lang}: the questions, the choices and what they write are in the writer’s language`, async ({page, baseURL}) => {
  await writer(page, baseURL!, {lang});
  const w = (k: WorkKey) => sayWork(lang === 'ar' ? AR : {WORK, SAID}, lang, k), say = (k: string) => sayText(lang === 'ar' ? AR : {WORK, SAID}, lang, k), work = {hi: 'शादी का खाना', ta: 'திருமண சாப்பாடு', ar: 'طعام العرس'}[lang];
  for (const x of [work, 'Meera', work, '50000']) { await box(page).fill(x); await press(page, w('Next')); }
  await press(page, say('No fixed date')); await press(page, say('Half now, half when it is done'));
  await expect(sheet(page)).toContainText(say('The rest when the work is done.'));
  await press(page, say('When it is handed over')); await press(page, say('Work done is paid for, the rest goes back'));
  const text = (await page.locator('main').innerText()).replace(/Meera|ContractLock|USD|INR/g, '');
  expect(text.match(/[A-Za-z]{2,}/g) ?? []).toEqual([]); expect(text).not.toContain('।.');
  await press(page, w('Save and make the link'));
  expect((await saved(page)).content.notes).toBe(say('If either side cancels, the work done up to that day is paid for, and anything paid beyond that is returned within 7 days.'));
});

test('on a phone the save button is never under the menu, however long the question', async ({page, baseURL}) => {
  await page.setViewportSize({width: 360, height: 740}); await writer(page, baseURL!, {pays: true}); await basics(page, 'TEST Rental and deposit', 'Mr Iyer', 'Flat 4B, handed over clean', '45000');
  const button = page.getByRole('button', {name: 'Save and make the link'});
  for (const height of [560, 620, 680, 740, 800, 860, 920]) {
    await page.setViewportSize({width: 360, height}); await page.evaluate(() => scrollTo(0, 0));
    expect(await button.evaluate(b => { const r = b.getBoundingClientRect(); return [r.top + 3, r.bottom - 3].map(y => b.contains(document.elementFromPoint(r.left + r.width / 2, y))); }), 'at ' + height).toEqual([true, true]);
  }
});

for (const mode of ['light', 'dark']) test(`${mode}: the page fits a phone, every target can be hit, and axe finds nothing`, async ({page, baseURL}) => {
  await page.setViewportSize({width: 360, height: 740});
  await writer(page, baseURL!, {mode}); await basics(page); await box(page).fill(day(20)); await press(page, 'Next'); await press(page, 'Half now, half when it is done');
  const look = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const small = await page.locator('.paper button, [aria-labelledby="ask-h"] button, [role=group] button').evaluateAll(all => all.filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [e.getAttribute('aria-label') ?? e.textContent, Math.round(r.width), Math.round(r.height)] as const; }).filter(([, a, b]) => a < 24 || b < 32));
    expect(small).toEqual([]);
    await page.evaluate(readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')); // not as a script of the page: its policy refuses those
    const bad = await page.evaluate(async () => { const r = await (window as unknown as {axe: {run: (c: Document, o: object) => Promise<{violations: {id: string; nodes: {html: string}[]}[]}>}}).axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']}); return r.violations.map(v => v.id + ': ' + v.nodes.map(n => n.html.slice(0, 160)).join(' | ')); });
    expect(bad).toEqual([]);
  };
  await page.waitForTimeout(1700); // the flash on the line just written has faded
  await look();
  await change(page, 'Poster design').click(); await look();
  await page.keyboard.press('Escape'); await change(page, 'Price').click(); await look();
});
