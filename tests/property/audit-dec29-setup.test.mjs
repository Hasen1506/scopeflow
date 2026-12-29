// Audit of Dec 29, area "setup": configuration, deployment files, the tests' own quality, the API description.
import '../support/ts-resolve.mjs';
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
/** Every source file under the folders, as paths from the project root. */
const sources = dirs => dirs.flatMap(dir => readdirSync(new URL(dir, root), {recursive: true}).map(f => `${dir}/${f}`.replaceAll('\\', '/')).filter(f => /\.(?:ts|tsx|mjs|mts)$/.test(f)));

// ---- The hourly call to the live app ------------------------------------------------------------------------
const TICK = '/api/jobs/tick', PUBLISHED = 'https://contractlock.ai.studio', RUN = 'https://contractlock-abc123.a.run.app';
async function runTick(env, answers) {
  const {tick} = await import('../../scripts/call-tick.mjs'), calls = [];
  const result = await tick(env, {wait: async () => {}, fetchImpl: async (url, init) => {
    calls.push({url, token: init.headers.Authorization ?? null});
    const a = answers[new URL(url).origin] ?? {status: 204}, one = Array.isArray(a) ? a.shift() : a;
    if (one.status === 0) throw new Error('connect ECONNREFUSED');
    return new Response(one.body === undefined ? null : JSON.stringify(one.body), {status: one.status});
  }});
  return {...result, calls, text: result.lines.join('\n')};
}
const elsewhere = canonical => ({status: 421, body: {error: 'x', code: 'misdirected_request', canonical_url: canonical}});

test('INF-02: the hourly call follows a 421 to the app’s own Cloud Run address, without the token, and says what to set', async () => {
  const r = await runTick({TOKEN: 'operator-secret'}, {[PUBLISHED]: elsewhere(RUN + TICK)});
  assert.equal(r.ok, true);
  assert.deepEqual(r.calls, [{url: PUBLISHED + TICK, token: null}, {url: RUN + TICK, token: null}]);
  assert.match(r.text, new RegExp(`Set the repository variable SCOPEFLOW_APP_URL .*${RUN.replaceAll('.', '\\.')}`));
  assert.ok(!r.text.includes('operator-secret'));
});
test('INF-02: the hourly call never follows a 421 to a stranger, and the token goes only to the configured address', async () => {
  for (const bad of ['https://evil.example' + TICK, 'https://run.app.evil.example' + TICK, 'http://x.a.run.app' + TICK, 'https://u:p@x.a.run.app' + TICK, 'https://x.a.run.app:8443' + TICK, RUN + '/api/other', RUN + TICK + '?a=1', 'nonsense', undefined]) {
    const r = await runTick({SCOPEFLOW_APP_URL: PUBLISHED + '/', TOKEN: 'operator-secret'}, {[PUBLISHED]: elsewhere(bad)});
    assert.equal(r.ok, false, String(bad));
    assert.deepEqual(r.calls, [{url: PUBLISHED + TICK, token: 'Bearer operator-secret'}], String(bad));
    assert.match(r.text, /::error .*SCOPEFLOW_APP_URL/);
  }
  const own = await runTick({SCOPEFLOW_APP_URL: PUBLISHED, TOKEN: 'operator-secret'}, {[PUBLISHED]: elsewhere(RUN + TICK)});
  assert.equal(own.calls[1].token, null, 'an address from an answer is not configured');
  const set = await runTick({SCOPEFLOW_APP_URL: RUN, TOKEN: 'operator-secret'}, {[RUN]: {status: 200, body: {ran: []}}});
  assert.deepEqual([set.ok, set.calls], [true, [{url: RUN + TICK, token: 'Bearer operator-secret'}]]);
});
test('INF-02: the hourly call tries a passing fault again, fails on a lasting one, and refuses a bad address before calling', async () => {
  const again = await runTick({}, {[PUBLISHED]: [{status: 0}, {status: 503, body: {}}, {status: 204}]});
  assert.deepEqual([again.ok, again.calls.length], [true, 3]);
  const down = await runTick({}, {[PUBLISHED]: {status: 0}});
  assert.deepEqual([down.ok, down.calls.length], [false, 3]);
  assert.match(down.text, /::error .*did not answer/);
  const unset = await runTick({}, {[PUBLISHED]: {status: 503, body: {code: 'not_configured'}}});
  assert.equal(unset.ok, false); assert.match(unset.text, /APP_URL/);
  assert.equal((await runTick({}, {[PUBLISHED]: {status: 308}})).ok, false);
  for (const bad of ['http://contractlock.ai.studio', 'contractlock.ai.studio', 'https://a:b@contractlock.ai.studio']) {
    const r = await runTick({SCOPEFLOW_APP_URL: bad, TOKEN: 'operator-secret'}, {});
    assert.deepEqual([r.ok, r.calls], [false, []], bad); assert.match(r.text, /not an https address/);
  }
});
