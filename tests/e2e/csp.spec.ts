import {existsSync, readFileSync} from 'node:fs';
import {test, expect, type Page} from '@playwright/test';
import {signInApi} from './session';

// SEC-13: only the app's own scripts run inline. Every page still works, and one slipped into a page does nothing.
const refused = (page: Page) => page.addInitScript(() => { const w = window as unknown as {refused: string[]}; w.refused = []; document.addEventListener('securitypolicyviolation', e => w.refused.push(`${e.violatedDirective} ${e.blockedURI} ${e.sample}`)); });
const refusals = (page: Page) => page.evaluate(() => (window as unknown as {refused: string[]}).refused);
// Every page Next.js built in advance, from its own list, and the ones built for each request.
const manifest = '.next/prerender-manifest.json';
const built = existsSync(manifest) ? Object.keys((JSON.parse(readFileSync(manifest, 'utf8')) as {routes: object}).routes).filter(p => !/^\/_|\.\w+$|opengraph-image/.test(p)) : ['/', '/hub', '/check', '/verify', '/terms'];
const fresh = ['/plans', '/share', '/auth/sign-in', '/auth/sign-up', '/nothing-here', '/review/' + 'a'.repeat(64), '/pay/' + 'b'.repeat(64), '/cosign/' + 'c'.repeat(64), '/templates/shared/none'];

for (const who of ['a visitor', 'someone signed in']) test(`no page needs a script the policy refuses: ${who}`, async ({context, page, baseURL}) => {
  test.setTimeout(120_000);
  if (who !== 'a visitor') await signInApi(context.request, baseURL!, {name: 'TEST Policy', email: `csp-${Date.now()}@example.test`});
  await refused(page);
  for (const path of [...built, ...fresh]) {
    const answer = await page.goto(path, {waitUntil: 'load'});
    const policy = answer!.headers()['content-security-policy'] ?? '', scripts = policy.split('; ').find(d => d.startsWith('script-src')) ?? '';
    expect(scripts, path).toMatch(/'(nonce|sha256)-/);
    expect(scripts, path).not.toContain('unsafe');
    // React has taken over the page: its own start scripts ran.
    await expect.poll(() => page.evaluate(() => Object.keys(document.querySelector('main') ?? document.body).some(k => k.startsWith('__react'))), {message: path}).toBe(true);
    expect(await refusals(page), path).toEqual([]);
  }
});

test('a script written into a page does not run, and no two visits share their mark', async ({page, request}) => {
  const marks = new Set<string>();
  for (let i = 0; i < 3; i++) marks.add(/'nonce-([^']+)'/.exec((await request.get('/auth/sign-in')).headers()['content-security-policy'])![1]);
  expect(marks.size).toBe(3);
  await refused(page);
  for (const path of ['/', '/auth/sign-in', '/nothing-here']) {
    await page.route('**' + path, async route => {
      const r = await route.fetch(), html = await r.text();
      await route.fulfill({response: r, body: html.replace('</body>', '<script>window.slipped="yes"</script><img src="data:," onerror="window.slipped=\'yes\'"></body>')});
    });
    await page.goto(path);
    expect(await page.evaluate(() => (window as unknown as {slipped?: string}).slipped), path).toBeUndefined();
    expect((await refusals(page)).join(' '), path).toContain('script-src');
  }
});
