import {test, expect, type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {signInApi} from './session';
import {WORK, SAID} from '../../lib/i18n/work-strings';
import {LOOK_STRINGS} from '../../lib/i18n/look-strings';
import {signsOutOfPlace} from '../support/signs';
import * as AR from '../../lib/i18n/ar-work';
import '../../lib/i18n/ar-app';
import {sayText, sayWork, type WorkKey} from '../../lib/i18n/work';
import {ack} from '../support/local.mjs';

// The changes, money and invoice panels for an owner who reads Hindi, Tamil or Arabic. Fictional data only.
const bookOf = (lang: 'hi' | 'ta' | 'ar') => lang === 'ar' ? AR : {WORK, SAID};
/** An Arabic page runs from right to left, and nothing on it is wider than the window. */
const runs = async (page: Page, lang: string) => { expect(await page.evaluate(() => document.documentElement.dir)).toBe(lang === 'ar' ? 'rtl' : 'ltr'); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(await page.evaluate(signsOutOfPlace)).toEqual([]); };
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const MINE = ['एक video', 'ஒரு video', 'عمل video', 'TEST Packaging', 'Kaveri Foods', 'Label design', 'Two more labels', 'Asked on a call', 'Kavya N', 'Asha Studio', 'On signature', 'On completion', 'When is the label design ready?', 'Matt paper'];

/** English words a reader would meet: not what people wrote, nor the terms everybody uses as they are, nor the tax table, which keeps the Act's own words. */
async function englishLeft(page: Page) {
  const lines = await page.locator('main').evaluate(main => {
    const out: string[] = [], walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode, p = n.parentElement!; if (p.closest('option,script,style,[lang=en],[hidden],table') || !p.getClientRects().length) continue; out.push(n.nodeValue ?? ''); }
    for (const e of main.querySelectorAll('[aria-label],[placeholder],[title]')) if (e.getClientRects().length) for (const a of ['aria-label', 'placeholder', 'title']) out.push(e.getAttribute(a) ?? '');
    return out;
  });
  return lines.map(l => MINE.reduce((t, x) => t.split(x).join(''), l)).filter(l => (l.match(/[A-Za-z]{2,}/g) ?? []).some(w => !/^(ContractLock|WhatsApp|PDF|JSON|ZIP|GST|GSTIN|TDS|UPI|UTR|MSMED|MSME|UDYAM|TN|PR|INV|CO|CN|UTC|QR|AI|BSA|Act|INR|USD|EUR|RBI|CA|IN|Udyam|Income|tax|Figma)$/.test(w)));
}

for (const lang of ['hi', 'ta', 'ar'] as const) test(`${lang}: a request is answered, a payment recorded and an invoice issued without meeting English`, async ({page, baseURL}) => {
  test.setTimeout(90_000);
  const w = (k: WorkKey, vars?: Record<string, string | number>) => sayWork(bookOf(lang), lang, k, vars), H = {Origin: baseURL!};
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `panel-${randomUUID()}@example.test`});
  const post = async (path: string, data: object) => { const r = await page.request.post(path, {headers: H, data}); expect(r.ok(), path + ' ' + await r.text()).toBe(true); return r.json(); };
  await page.request.put('/api/theme', {headers: H, data: {theme: 'e', mode: 'light'}});
  const job = (await post('/api/scopes', {title: 'TEST Packaging', client: 'Kaveri Foods', deliverables: '', items: [{id: 'a', title: 'Label design', qty: 1, unit: '', price: 40000, acceptance: ''}], client_inputs: [], exclusions: '', fee: 40000, currency: 'INR', revisions: 2, due: day(30), notes: '', tax_label: 'GST', tax_pct: 18})).scope;
  await post('/api/review/' + job.token, await ack(baseURL!, job.token, {decision: 'approved', signer: 'Kavya N', comment: '', version: 1}));
  const ask = {hi: 'क्या आप एक video भी बना देंगे?', ta: 'ஒரு video கூடச் செய்து தர முடியுமா?', ar: 'هل يمكنك عمل video أيضًا؟'}[lang];
  await post(`/api/review/${job.token}/request`, {text: ask, name: 'Kavya N'});
  await post(`/api/scopes/${job.project_id}/ledger`, {kind: 'change_order', baseline_version: 1, payload: {title: 'Two more labels', reason: 'Asked on a call', request_quote: '', add_items: [{id: 'c', title: 'Two more labels', qty: 1, unit: '', price: 8000, acceptance: ''}], remove_item_ids: [], fee_delta: 8000, days_delta: 4, revisions_delta: 0}});
  await page.addInitScript(l => localStorage.setItem('scopeflow:client-lang', l), lang);

  // Changes: the client wrote in this language, so the suggested answer is in it too.
  await page.goto(`/?project=${job.project_id}&tab=changes`);
  const desk = page.getByLabel(w('{who} asked for something more', {who: 'Kavya N'}));
  await expect(desk.getByText(ask)).toBeVisible();
  await expect(desk.locator('p', {hasText: '“'}).last()).toContainText({hi: 'धन्यवाद', ta: 'நன்றி', ar: 'شكرًا'}[lang]);
  // Pasting one in English gives an English answer to send back, with everything else still in the owner's language.
  await page.getByLabel(w('Did they ask for anything else?')).fill('When is the label design ready?');
  await expect(page.getByText(/Thanks! That’s part of what we agreed/)).toBeVisible();
  expect((await englishLeft(page)).filter(l => !/Thanks! That’s part/.test(l))).toEqual([]);
  await page.getByLabel(w('Did they ask for anything else?')).fill('');

  await runs(page, lang);
  // Say no in this language, with the button that says so.
  await desk.getByRole('button', {name: w('Say no'), exact: true}).click();
  await desk.getByLabel(w('Why not? {who} reads this', {who: 'Kaveri Foods'})).fill({hi: 'अभी समय नहीं है', ta: 'இப்போது நேரம் இல்லை', ar: 'لا وقت لدي الآن'}[lang]);
  await desk.getByRole('button', {name: w('Answer no'), exact: true}).click();
  await expect(desk).toBeHidden();

  // Money. An invoice prints a business name, so without one it is refused: said in this language, with the way there.
  const money = `/?project=${job.project_id}&tab=money`, amount = page.getByLabel(w('Amount before tax, the taxable value ({cur})', {cur: 'INR'})), issue = page.getByRole('button', {name: w('Issue invoice'), exact: true});
  await page.goto(money);
  await page.getByRole('button', {name: w('Create invoice'), exact: true}).click();
  await amount.fill('5000');
  await issue.click();
  await expect(page.getByRole('link', {name: w('Add business details')})).toBeVisible();
  expect(await englishLeft(page)).toEqual([]);
  const {profile} = await (await page.request.get('/api/profile')).json();
  expect((await page.request.put('/api/profile', {headers: H, data: {...profile, business_name: 'Asha Studio'}})).ok()).toBe(true);

  // A payment recorded here moves what is left to invoice at once (it used to wait for the next visit).
  await page.goto(money);
  await expect(page.getByTestId('invoiceable')).toContainText('₹47,200.00');
  await page.getByRole('button', {name: w('Record a payment'), exact: true}).click();
  await page.getByLabel(w('Amount received')).fill('10000');
  expect(await englishLeft(page)).toEqual([]);
  await page.getByRole('button', {name: w('Record payment'), exact: true}).last().click();
  await expect(page.getByText(w('Recorded by you'), {exact: true}).first()).toBeVisible();
  await expect(page.getByTestId('invoiceable')).toContainText(w(', plus {amount} received as an advance that the final invoice adjusts', {amount: '₹10,000.00'}));

  await page.getByRole('button', {name: w('Create invoice'), exact: true}).click();
  await amount.fill('5000');
  expect(await englishLeft(page)).toEqual([]);
  await issue.click();
  await expect(issue).toBeHidden();
  await expect(page.locator('main').getByText(/INV-/).first()).toBeVisible();
  expect(await englishLeft(page)).toEqual([]);
  expect(sayText(bookOf(lang), lang, 'Bank transfer')).not.toBe('Bank transfer');
});

for (const lang of ['hi', 'ta', 'ar'] as const) test(`${lang}: an agreement is written, refused, corrected and saved, and shows on the list, without meeting English`, async ({page, baseURL}) => {
  test.setTimeout(90_000);
  const w = (k: WorkKey, vars?: Record<string, string | number>) => sayWork(bookOf(lang), lang, k, vars), H = {Origin: baseURL!}, look = (theme: string) => page.request.put('/api/theme', {headers: H, data: {theme, mode: 'light'}});
  await signInApi(page.request, baseURL!, {name: 'Asha', email: `write-${randomUUID()}@example.test`});
  await look('e');
  await page.addInitScript(l => localStorage.setItem('scopeflow:client-lang', l), lang);
  await page.goto('/?new=1');
  await page.getByRole('button', {name: LOOK_STRINGS[lang].write, exact: true}).click();
  const field = (n: string) => page.locator(`[data-scope-field=${n}]`), save = page.getByRole('button', {name: w('Save & create review link')});
  // The whole form is still there, behind one link on the page they will see (write-page.spec.ts has the page itself).
  await page.getByRole('button', {name: w('Show all details')}).click();
  await expect(field('title')).toBeVisible();
  // Every folded part of the form is opened, and an empty form is refused in the same language, at the fields.
  await page.locator('main details').evaluateAll(all => all.forEach(d => { (d as HTMLDetailsElement).open = true; }));
  await save.click();
  await expect(page.locator('.error-text').first()).toBeVisible();
  // The box for an email address and the name of a tax show the form of the answer, which is not a word to read.
  const left = async () => (await englishLeft(page)).filter(l => !/client@example\.com|Sales tax|^Ctrl/.test(l));
  expect(await left()).toEqual([]);

  await field('title').fill('TEST Packaging');
  await field('client').fill('Kaveri Foods');
  await page.locator('[data-scope-field=items] input').first().fill('Label design');
  await field('fee').fill('40000');
  await page.getByRole('button', {name: '50% / 50%'}).click();
  // What the quick split writes goes into the agreement, so it is the owner's own text from here on.
  await expect(page.locator('main').getByText(/⚠|NaN|undefined/)).toHaveCount(0);
  await save.click();
  await expect(page).toHaveURL(/project=/);
  const id = new URL(page.url()).searchParams.get('project')!;
  await page.goto(`/?project=${id}`);
  await expect(page.getByRole('heading', {name: 'TEST Packaging'}).first()).toBeVisible();
  expect(await left()).toEqual([]);

  // The other look has its own list of projects, its stages and its figures.
  await look('b');
  await page.goto('/');
  await expect(page.getByRole('heading', {name: w('Waiting for the client')})).toBeVisible();
  expect(await left()).toEqual([]);
  await runs(page, lang);
  await page.getByRole('button', {name: 'TEST Packaging'}).click();
  await expect(page.locator('.tracker')).toContainText(sayText(bookOf(lang), lang, 'After approval'));
});
