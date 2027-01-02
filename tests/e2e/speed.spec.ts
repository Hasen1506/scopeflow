import {test, expect} from '@playwright/test';
import {OLD_LOOK} from './old-look';
import {signInApi} from './session';

// What a phone on a slow line feels: nothing jumps while the workspace loads, the client's page asks for the
// scope at once and only once, and nobody downloads the owner's tools to read an agreement.
const scope = {title: 'TEST Speed', client: 'TEST Kaveri Foods', deliverables: 'Label design', exclusions: '', fee: 40000, currency: 'INR', revisions: 2, due: '', notes: ''};

for (const old of [false, true]) test(`the signed-in workspace does not jump while it loads, in the ${old ? 'old' : 'new'} look`, async ({browser, baseURL}) => {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({viewport: {width, height: 900}, ...(old ? {storageState: OLD_LOOK} : {})});
    await signInApi(context.request, baseURL!, {name: 'TEST Speed', email: `speed-${width}-${Date.now()}@example.test`});
    for (const n of [1, 2, 3]) expect((await context.request.post('/api/scopes', {headers: {Origin: baseURL!}, data: {...scope, title: 'TEST Speed ' + n}})).ok()).toBe(true);
    const page = await context.newPage();
    // Whoever keeps the old look has been here before, so the browser knows that they are signed in.
    if (old) await page.goto('/auth/sign-in', {waitUntil: 'networkidle'});
    // Slow answers, as on a phone: the page shows its loading state long enough to matter.
    await page.route('**/api/**', async route => { await new Promise(r => setTimeout(r, 300)); await route.continue(); });
    await page.addInitScript(() => { const w = window as unknown as {shift: number; moved: string[]}; w.shift = 0; w.moved = []; new PerformanceObserver(l => { for (const e of l.getEntries() as unknown as {value: number; hadRecentInput: boolean; sources: {node: Element | null}[]}[]) if (!e.hadRecentInput) { w.shift += e.value; w.moved.push(e.value.toFixed(3) + ' ' + e.sources.map(x => x.node?.className ?? x.node?.nodeName).join(' | ')); } }).observe({type: 'layout-shift', buffered: true}); });
    await page.goto('/');
    await expect(old ? page.locator('.project-row') : page.getByText('TEST Kaveri Foods has your agreement')).toHaveCount(3);
    await page.waitForTimeout(500);
    const {shift, moved} = await page.evaluate(() => { const w = window as unknown as {shift: number; moved: string[]}; return {shift: w.shift, moved: w.moved}; });
    expect(shift, `${width} px: ${moved.join('; ')}`).toBeLessThan(0.1);
    await context.close();
  }
});

test('before the page’s code has arrived, someone signed in sees their place being prepared and a visitor the landing page', async ({browser, baseURL}) => {
  for (const old of [false, true]) {
    const context = await browser.newContext({viewport: {width: 390, height: 844}, ...(old ? {storageState: OLD_LOOK} : {})}), page = await context.newPage();
    const withoutCode = async () => {
      await page.route('**/_next/static/**/*.js', r => r.abort());
      await page.goto('/');
      const seen = [await page.locator('.landing').isVisible(), await page.locator('.boot-skeleton').isVisible()];
      await page.unroute('**/_next/static/**/*.js');
      return seen;
    };
    expect(await withoutCode(), 'a visitor').toEqual([true, false]);
    await signInApi(context.request, baseURL!, {name: 'TEST Speed', email: `speed-code-${old}-${Date.now()}@example.test`});
    await page.goto('/auth/sign-in', {waitUntil: 'networkidle'});
    expect(await withoutCode(), 'someone who was here before').toEqual([false, true]);
    await context.close();
  }
});

test('the header is one line on every phone and tablet, also before its letters have arrived', async ({browser}) => {
  for (const width of [320, 360, 390, 800]) {
    const context = await browser.newContext({viewport: {width, height: 800}}), page = await context.newPage();
    await page.route('**/*.woff2', r => r.abort());
    await page.goto('/auth/sign-in');
    const signIn = page.getByRole('banner').getByRole('link', {name: 'Sign in'});
    await expect(signIn).toBeVisible();
    expect(await signIn.evaluate(e => e.closest('header')!.getBoundingClientRect().height), `${width} px`).toBeLessThanOrEqual(width < 760 ? 66 : 78);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} px`).toBeLessThanOrEqual(width);
    // Letters come from the device until the app's own arrive, and some devices have wide ones.
    await page.addStyleTag({content: 'header{letter-spacing:.06em}'});
    const list = page.getByRole('banner').getByRole('combobox');
    for (const lang of ['en', 'hi', 'ta', 'ar']) {
      await list.selectOption(lang);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      const seen = await page.evaluate(() => {
        const header = document.querySelector('header')!, box = (e: Element) => e.getBoundingClientRect();
        const brand = header.querySelector('a')!, name = box(brand.querySelector('span')!), room = box(brand), list = box(header.querySelector('select')!), signIn = box(header.querySelector('a[href="/auth/sign-in"]')!);
        return {cut: Math.ceil(Math.max(0, name.right - room.right) + Math.max(0, room.left - name.left)), touching: list.left < signIn.right && signIn.left < list.right, wider: document.documentElement.scrollWidth - innerWidth, height: box(header).height};
      });
      expect(seen, `${width} px, ${lang}`).toEqual({cut: 0, touching: false, wider: 0, height: width < 760 ? 64 : 76});
    }
    await context.close();
  }
});

test('opening the app signed in asks for everything at once, and once: no answer waits for another', async ({browser, baseURL}) => {
  for (const [path, heading] of [['/', 'TEST Speed'], ['/money', 'No money agreed yet']]) {
    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    await signInApi(context.request, baseURL!, {name: 'TEST Speed', email: `speed-open-${Date.now()}@example.test`});
    expect((await context.request.post('/api/scopes', {headers: {Origin: baseURL!}, data: scope})).ok()).toBe(true);
    const page = await context.newPage(), asked: string[] = [], first: string[] = [];
    let answered = false;
    page.on('request', r => { const p = new URL(r.url()).pathname; if (!p.startsWith('/api/')) return; asked.push(p); if (!answered) first.push(p); });
    // A line on which each answer takes a while, as from another continent.
    await page.route('**/api/**', async route => { await new Promise(r => setTimeout(r, 1200)); answered = true; await route.continue(); });
    await page.goto(path);
    await expect(page.getByText(heading).first()).toBeVisible();
    for (const need of ['/api/auth/session', '/api/theme', '/api/scopes', '/api/overview', '/api/payments/claims', ...(path === '/' ? ['/api/me', '/api/unsaved-draft', '/api/settings', '/api/profile', '/api/templates'] : [])]) {
      expect(first, `${path}: before any answer`).toContain(need);
      expect(asked.filter(p => p === need), `${path}: ${need} is asked once`).toHaveLength(1);
    }
    // What was asked early is used once: a later look at the same address asks the server again.
    expect(await page.evaluate(() => Object.keys((window as unknown as {__early?: {got: object}}).__early?.got ?? {}))).toEqual([]);
    await context.close();
  }
});

test('a visitor downloads only the letters they read, not those of the other languages', async ({browser}) => {
  for (const [path, width] of [['/', 390], ['/auth/sign-in', 1280], ['/hub', 390]] as const) {
    const page = await (await browser.newContext({viewport: {width, height: 844}})).newPage(), sizes: number[] = [], api: string[] = [];
    page.on('response', async r => { if (r.url().includes('.woff2')) sizes.push((await r.body()).length / 1024); });
    page.on('request', r => { if (r.url().includes('/api/unsaved-draft') || r.url().includes('/api/scopes')) api.push(r.url()); });
    await page.goto(path, {waitUntil: 'networkidle'});
    await expect(width === 390 ? page.getByRole('combobox', {name: 'Interface language'}) : page.getByRole('banner')).toContainText('العربية');
    expect(sizes.reduce((a, b) => a + b, 0), `${path}: KiB of letters`).toBeLessThan(300);
    expect(api, 'nothing is asked early for a visitor').toEqual([]);
    await page.context().close();
  }
});

test('the client’s page asks for the scope once, early, and loads no owner tools', async ({browser, baseURL}) => {
  const owner = await browser.newContext();
  await signInApi(owner.request, baseURL!, {name: 'TEST Speed', email: `speed-c-${Date.now()}@example.test`});
  const {token, project_id} = (await (await owner.request.post('/api/scopes', {headers: {Origin: baseURL!}, data: scope})).json()).scope;
  const page = await (await browser.newContext()).newPage(), cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  let script = 0; const kinds = new Map<string, string>(), asked: string[] = [];
  cdp.on('Network.responseReceived', e => { kinds.set(e.requestId, e.type); });
  cdp.on('Network.loadingFinished', e => { if (kinds.get(e.requestId) === 'Script') script += e.encodedDataLength; });
  page.on('request', r => { if (new URL(r.url()).pathname === '/api/review/' + token) asked.push(r.resourceType()); });
  await page.goto('/review/' + token, {waitUntil: 'networkidle'});
  await expect(page.getByRole('heading', {name: 'TEST Speed'})).toBeVisible();
  await expect(page.locator(`link[rel=preload][as=fetch][href="/api/review/${token}"]`)).toHaveCount(1);
  expect(asked, 'the early request is the one the page uses').toHaveLength(1);
  expect(script / 1024, 'KiB of script').toBeLessThan(430);
  const seen = (await (await owner.request.get('/api/overview')).json()).projects.find((p: {project_id: string}) => p.project_id === project_id);
  expect(seen.viewed.count, 'opened once').toBe(1);
  await page.context().close(); await owner.close();
});

test('every public page is its own address for search engines, with its own title and description', async ({request, baseURL}) => {
  const titles = new Set<string>();
  const pages = ['/hub', '/templates', '/check', '/vault', '/plans', '/msme-interest', '/reviewer-guide', '/about', '/contact', '/support', '/privacy', '/terms', '/refund'];
  for (const path of pages) {
    const html = await (await request.get(path)).text();
    expect(new URL(/<link rel="canonical" href="([^"]+)"/.exec(html)![1], baseURL).pathname, path).toBe(path);
    titles.add(/<title>([^<]+)</.exec(html)![1]);
  }
  expect(titles.size).toBe(pages.length);
  const robots = await (await request.get('/robots.txt')).text(), sitemap = await (await request.get('/sitemap.xml')).text();
  expect(robots).toContain('Disallow: /templates/shared/');
  for (const path of pages) expect(sitemap).toContain(path + '</loc>');
});
