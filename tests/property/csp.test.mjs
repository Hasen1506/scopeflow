// SEC-13: what the content security policy lets run, checked on its text and on the fingerprints it is made of.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

process.env.NODE_ENV = 'production';
const {contentSecurityPolicy, inlineScripts} = await import('../../lib/csp.ts');
const sha = s => 'sha256-' + createHash('sha256').update(s).digest('base64');
const scripts = policy => policy.split('; ').find(d => d.startsWith('script-src '));
test('SEC-13: nothing runs inline that the policy does not name', () => {
  const none = contentSecurityPolicy([], true);
  assert.equal(scripts(none), "script-src 'self' https://checkout.razorpay.com https://apis.google.com");
  for (const d of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "default-src 'self'"]) assert.ok(none.includes(d), d);
  assert.equal(scripts(contentSecurityPolicy(['nonce-abc'], true)), "script-src 'self' 'nonce-abc' https://checkout.razorpay.com https://apis.google.com");
  assert.match(scripts(contentSecurityPolicy([], false)), /'unsafe-inline' 'unsafe-eval'/, '`next dev` needs both');
});
test('SEC-13: the fingerprint of every inline script of a page is found, and of nothing else', () => {
  const html = '<head><script>a()</script><script src="/x.js" async></script><script type="application/ld+json">{"a":1}</script></head><body><script id="_R_">self.__next_f.push([1,"a</b>é"])</script>\n<script type="module">m()</script><script>a()</script></body>';
  assert.deepEqual(inlineScripts(html), [sha('a()'), sha('self.__next_f.push([1,"a</b>é"])'), sha('m()')]);
});
test('SEC-13: a page built on request gets a new mark each time, one built in advance its own scripts, and a strange address opens no file', async () => {
  const home = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'csp-')), {pagePolicy} = await import('../../lib/csp.ts');
  mkdirSync(join(dir, '.next/server/app'), {recursive: true});
  writeFileSync(join(dir, '.next/prerender-manifest.json'), JSON.stringify({routes: {'/': {}, '/hub': {}, '/lost': {}, '/_not-found': {}}}));
  writeFileSync(join(dir, '.next/server/app/index.html'), '<script>home()</script>');
  writeFileSync(join(dir, '.next/server/app/hub.html'), '<script>hub()</script>');
  writeFileSync(join(dir, '.next/server/app/_not-found.html'), '<script>lost()</script>');
  writeFileSync(join(dir, 'secret.html'), '<script>secret()</script>');
  process.chdir(dir);
  try {
    for (const [path, script] of [['/', 'home()'], ['/hub', 'hub()'], ['/hub/', 'hub()']]) { const s = scripts(pagePolicy(path)); assert.ok(s.includes(sha(script)) && !s.includes('nonce-') && !s.includes('unsafe'), path); }
    const marks = ['/auth/sign-in', '/auth/sign-in', '/../../secret', '/%2e%2e/secret'].map(p => { const s = scripts(pagePolicy(p)); assert.ok(s.includes(sha('lost()')) && !s.includes(sha('secret()')) && !s.includes('unsafe'), p); return /'nonce-([A-Za-z0-9+/=]{24})'/.exec(s)?.[1]; });
    assert.ok(marks.every(Boolean)); assert.equal(new Set(marks).size, marks.length);
    assert.match(scripts(pagePolicy('/lost')), /'unsafe-inline'/, 'a page that cannot be read still works');
  } finally { process.chdir(home); rmSync(dir, {recursive: true}); }
});
