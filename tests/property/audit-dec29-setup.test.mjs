// Audit of Dec 29, area "setup": configuration, deployment files, the tests' own quality, the API description.
import '../support/ts-resolve.mjs';
import '../support/fc-setup.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {existsSync, globSync, mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import fc from 'fast-check';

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

// ---- Settings: the code, .env.example and render.yaml ---------------------------------------------------------
/** Read by the code, and not in .env.example for the reason given. */
const NOT_FOR_OPERATORS = {
  NODE_ENV: 'set by Next and the host', RENDER: 'set by Render',
  AUDIT_BASE_URL: 'a developer script', BASE_URL: 'a developer script', CHROME_PATH: 'a developer script', COVERAGE_STRICT: 'the coverage check in CI',
  NEXT_BUILD_CPUS: 'build machine only (next.config.ts)', SCOPEFLOW_BUILD_SKIP_TYPECHECK: 'set by npm run build:capped',
  TOKEN: 'the hourly GitHub workflow', SCOPEFLOW_APP_URL: 'a repository variable for the hourly GitHub workflow (docs/DEPLOY.md)',
  SCOPEFLOW_OTP_DEV: 'local tests: codes are logged, never set it on a server (docs/DEPLOY.md)', SCOPEFLOW_OTP_DEV_LOG: 'as above',
  SCOPEFLOW_DEV_OPERATOR: 'local development (app/plans/page.tsx)', SCOPEFLOW_ESIGN_DOUBLE_SECRET: 'the eSign stand-in, localhost only',
  SCOPEFLOW_KMS_EMULATOR: 'the KMS stand-in, localhost only',
  ...Object.fromEntries(['RAZORPAY_API_URL', 'RAZORPAY_OAUTH_URL', 'RAZORPAY_BILLING_API_URL', 'STRIPE_API_URL', 'STRIPE_BILLING_API_URL', 'SCOPEFLOW_MAIL_API_URL', 'SCOPEFLOW_MODELS_API_URL', 'SCOPEFLOW_EMBEDDINGS_URL', 'WHATSAPP_API_URL',
    'SCOPEFLOW_MAIL_API_URL_RESEND', 'SCOPEFLOW_MAIL_API_URL_POSTMARK', 'SCOPEFLOW_MAIL_API_URL_SES', 'SCOPEFLOW_OPENAI_URL', 'SCOPEFLOW_ANTHROPIC_URL', 'SCOPEFLOW_GEMINI_URL'].map(k => [k, 'points a provider at a stand-in, for tests'])),
};
/** Names the code puts together from parts; a new pattern has to be added here. */
const BUILT = {
  '`SCOPEFLOW_MAIL_API_URL_${provider.toUpperCase()}`': ['SCOPEFLOW_MAIL_API_URL_RESEND', 'SCOPEFLOW_MAIL_API_URL_POSTMARK', 'SCOPEFLOW_MAIL_API_URL_SES'],
  '`RAZORPAY_BILLING_PLAN_${plan.toUpperCase()}_${interval.toUpperCase()}`': ['PRO_MONTH', 'PRO_YEAR', 'AGENCY_MONTH', 'AGENCY_YEAR'].map(x => 'RAZORPAY_BILLING_PLAN_' + x),
  '`STRIPE_BILLING_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`': ['PRO_MONTH', 'PRO_YEAR', 'AGENCY_MONTH', 'AGENCY_YEAR'].map(x => 'STRIPE_BILLING_PRICE_' + x),
  '`SCOPEFLOW_${ENV_NAME[config.provider]}_URL`': ['SCOPEFLOW_OPENAI_URL', 'SCOPEFLOW_ANTHROPIC_URL', 'SCOPEFLOW_GEMINI_URL'],
  "key + '_CAREFUL'": ['OPENAI', 'ANTHROPIC', 'GEMINI'].map(x => `SCOPEFLOW_${x}_MODEL_CAREFUL`),
  key: ['OPENAI', 'ANTHROPIC', 'GEMINI'].map(x => `SCOPEFLOW_${x}_MODEL`), // lib/llm.ts modelFor
  "'SCOPEFLOW_LIMIT_' + key.toUpperCase()": ['SCOPEFLOW_LIMIT_PROJECTS'], // one example stands for all of them
  'd.key': ['OPENAI_API_KEY', 'VOYAGE_API_KEY'], k: [], // lib/embeddings.ts DEFAULTS; lib/mail.ts v('NAME'), read below
};
function settingsInCode() {
  const found = new Map(), add = (name, file) => found.set(name, file);
  for (const file of [...sources(['lib', 'app', 'db', 'scripts', 'config', 'components', 'hooks']), 'next.config.ts', 'proxy.ts']) {
    const text = read(file);
    for (const m of text.matchAll(/\benv\.([A-Z][A-Z0-9_]{2,})/g)) add(m[1], file);
    for (const m of text.matchAll(/\benv\[((?:`[^`]*`|'[^']*'|[^\]`'])+)\]/g)) {
      const plain = /^'([A-Z0-9_]+)'$/.exec(m[1]);
      if (plain) { add(plain[1], file); continue; }
      if (/^\d+$/.test(m[1])) continue;
      assert.ok(m[1] in BUILT, `${file} builds the name of a setting: env[${m[1]}]. Add it to BUILT`);
      for (const name of BUILT[m[1]]) add(name, file);
    }
    if (file === 'lib/mail.ts') for (const m of text.matchAll(/\bv\('([A-Z0-9_]+)'\)/g)) add(m[1], file);
  }
  return found;
}
const example = read('.env.example'), activeNames = [...example.matchAll(/^([A-Z][A-Z0-9_]+)=/gm)].map(m => m[1]), defaulted = [...example.matchAll(/^# ([A-Z][A-Z0-9_]+)=/gm)].map(m => m[1]);
const byPlatform = /^# (SQL_HOST.*)$/m.exec(example)[1].split(', ');

test('INF-02: .env.example names every setting the code reads, and none that it does not', () => {
  const code = settingsInCode(), listed = new Set([...activeNames, ...defaulted, ...byPlatform]);
  assert.ok(code.size > 120, 'the search still finds the settings');
  assert.deepEqual([...code].filter(([name]) => !listed.has(name) && !(name in NOT_FOR_OPERATORS)).map(([n, f]) => `${n} (${f})`), [], 'read by the code, missing in .env.example');
  assert.deepEqual([...listed].filter(name => !code.has(name)), [], 'listed, but nothing reads it');
  assert.deepEqual(Object.keys(NOT_FOR_OPERATORS).filter(name => listed.has(name) || !code.has(name)), [], 'an exception that is not needed any more');
  assert.equal(new Set([...activeNames, ...defaulted]).size, activeNames.length + defaulted.length, 'each name once');
});
test('INF-02: .env.example can be copied as it is: every empty value means "not set"', () => {
  for (const m of example.matchAll(/^([A-Z][A-Z0-9_]+)=(.*)$/gm)) assert.equal(m[2], '', m[1] + ' has no value in the example');
  const kept = [];
  for (const file of sources(['lib', 'app', 'config'])) for (const m of read(file).matchAll(/\benv\.([A-Z][A-Z0-9_]+)\s*\?\?(?!\s*(?:''|""|null|undefined))/g)) if (activeNames.includes(m[1])) kept.push(`${m[1]} (${file})`);
  assert.deepEqual(kept, [], 'an empty value here would replace the default');
});
test('INF-02: analytics ids are never made without a secret because the salt was left empty', async () => {
  const {distinctId} = await import('../../lib/analytics.ts');
  assert.equal(distinctId('owner', {SCOPEFLOW_ANALYTICS_SALT: '', SCOPEFLOW_SIGNING_SECRET: 's'.repeat(40)}), distinctId('owner', {SCOPEFLOW_SIGNING_SECRET: 's'.repeat(40)}));
  assert.notEqual(distinctId('owner', {SCOPEFLOW_ANALYTICS_SALT: ''}), distinctId('owner', {SCOPEFLOW_ANALYTICS_SALT: '', SCOPEFLOW_SIGNING_SECRET: 's'.repeat(40)}));
});
test('INF-02: render.yaml declares every setting that switches something on, with no secret in it', () => {
  const blocks = read('render.yaml').split(/\n(?=  - type: )/).slice(1), keys = b => [...b.matchAll(/^      - key: (\S+)/gm)].map(m => m[1]);
  const web = blocks.find(b => b.startsWith('  - type: web'));
  assert.deepEqual(activeNames.filter(k => !keys(web).includes(k)), []);
  const code = settingsInCode();
  for (const b of blocks) {
    assert.equal(new Set(keys(b)).size, keys(b).length, 'each key once');
    for (const k of keys(b)) assert.ok(code.has(k), `${k} is read by the code`);
    // A value written out is a plain default; anything secret comes from the dashboard or is generated there.
    for (const m of b.matchAll(/^      - key: (\S+)\n        value: /gm)) assert.doesNotMatch(m[1], /SECRET|TOKEN|KEY|PASSWORD|SALT|DATABASE|CERT/, m[1]);
    for (const m of b.matchAll(/envVarKey: (\S+)/g)) assert.ok(keys(web).includes(m[1]), `the web service has ${m[1]}`);
  }
  const models = blocks.find(b => /cron\.mjs check-models/.test(b));
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'SCOPEFLOW_LLM_PROVIDER']) assert.ok(keys(models).includes(k), 'the model check sees ' + k);
});

// ---- The tests themselves, dead files, and how modules hang together -----------------------------------------
test('TST-03: a failing property is shrunk to its smallest case', () => {
  const r = fc.check(fc.property(fc.array(fc.nat(100_000)), list => list.every(n => n < 1000)));
  assert.equal(r.failed, true);
  assert.deepEqual(r.counterexample, [[1000]]);
});
test('INF-05: the two hand-run walkthroughs start with whichever Chromium is installed', async () => {
  const site = createServer((_, res) => res.end('{}')).listen(0, '127.0.0.1');
  await new Promise(r => site.once('listening', r));
  const at = `http://127.0.0.1:${site.address().port}`, cwd = mkdtempSync(join(tmpdir(), 'walkthrough-'));
  try {
    for (const script of ['audit-100-e2e.mjs', 'walkthrough-120-real-users.mts']) {
      const file = fileURLToPath(new URL('scripts/' + script, root));
      const said = await new Promise(done => { let out = ''; const p = spawn(process.execPath, [file], {cwd, env: {PATH: process.env.PATH, AUDIT_BASE_URL: at, BASE_URL: at, CHROME_PATH: '/no/such/chrome'}}); p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', () => done(out)); });
      assert.match(said, /\/no\/such\/chrome/, script + ' got as far as starting the browser it was given');
      assert.doesNotMatch(said, /ERR_MODULE_NOT_FOUND/);
    }
  } finally { site.close(); rmSync(cwd, {recursive: true, force: true}); }
});

const SOURCE = sources(['app', 'lib', 'db', 'components', 'config', 'hooks']).filter(f => !/\.test\./.test(f));
/** What a file imports or re-exports as values, as project files. */
function valueImports(file) {
  const out = [], text = read(file).replace(/\/\*[\s\S]*?\*\/|(^|[^:'"`])\/\/.*$/gm, '$1');
  for (const m of text.matchAll(/\b(import|export)\s+(type\s+)?((?:[\w$*\s,]|\{[^}]*\})*?)\s*from\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    if (m[2]) continue;
    const names = /\{([^}]*)\}/.exec(m[3] ?? '');
    if (names && !m[3].replace(names[0], '').replace(',', '').trim() && names[1].split(',').map(x => x.trim()).filter(Boolean).every(x => x.startsWith('type '))) continue;
    const spec = m[4] ?? m[5];
    const base = spec.startsWith('@/') ? spec.slice(2) : spec.startsWith('.') ? normalize(join(dirname(file), spec)).replaceAll('\\', '/') : null;
    const hit = base && [base, base + '.ts', base + '.tsx', base + '.mjs', base + '/index.ts', base + '/index.tsx'].find(f => SOURCE.includes(f));
    if (hit) out.push(hit);
  }
  return out;
}
test('ARC-02: no module needs itself: value imports have no cycles', () => {
  const graph = new Map(SOURCE.map(f => [f, valueImports(f)])), state = new Map(), cycles = [];
  assert.ok(graph.get('lib/auth/server.ts').includes('lib/auth/session.ts'), 'the reader sees imports');
  const visit = (f, path) => {
    if (state.get(f) === 'done') return;
    if (state.get(f) === 'open') { cycles.push([...path.slice(path.indexOf(f)), f].join(' > ')); return; }
    state.set(f, 'open'); for (const g of graph.get(f)) visit(g, [...path, f]); state.set(f, 'done');
  };
  for (const f of SOURCE) visit(f, []);
  assert.deepEqual(cycles, []);
});
test('ARC-04: a table that db/client.ts does not know is always written with its schema', () => {
  const tables = new Set(readdirSync(new URL('db/migrations/', root)).flatMap(f => [...read('db/migrations/' + f).matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(?:scopeflow\.)?"?([a-z_0-9]+)"?/g)].map(m => m[1])));
  const known = /const tables = '([^']+)'/.exec(read('db/client.ts'))[1].split('|');
  assert.ok(tables.size > 70); assert.deepEqual(known.filter(t => !tables.has(t)), []);
  const bare = new RegExp(`\\b(?:FROM|JOIN|INTO|UPDATE)\\s+(?:ONLY\\s+)?(?:${[...tables].filter(t => !known.includes(t)).join('|')})\\b`, 'g');
  assert.deepEqual(sources(['app', 'lib', 'db', 'scripts']).flatMap(f => [...read(f).matchAll(bare)].map(m => `${f}: ${m[0]}`)), []);
});
test('INF-06: every file named for the standalone copy exists, the logo the app serves among them', async () => {
  const config = (await import('../../next.config.ts')).default, cwd = fileURLToPath(root);
  const named = [...new Set(Object.values(config.outputFileTracingIncludes).flat())].map(g => [g, globSync(g, {cwd})]);
  assert.deepEqual(named.filter(([, hits]) => !hits.length).map(([g]) => g), []);
  const files = named.flatMap(([, hits]) => hits.map(h => h.replaceAll('\\', '/')));
  for (const f of ['public/contractlock-logo.svg', 'public/contractlock-logo.jpg', 'public/contractlock-verify.mjs']) assert.ok(files.includes(f), f);
});
test('INF-09: the cron runner knows every job the app runs, and the scheduled reminders keep to the day', async () => {
  const {JOBS: app} = await import('../../lib/jobs/index.ts'), {JOBS: runner} = await import('../../scripts/cron.mjs');
  assert.deepEqual(Object.keys(runner).sort(), Object.keys(app).sort());
  for (const [job, [script]] of Object.entries(runner)) assert.ok(existsSync(script), job);
  assert.ok(runner.reminders.includes('--quiet-at-night'));
  // TST-01: what render.yaml starts is something the runner can do.
  const started = [...read('render.yaml').matchAll(/startCommand: node scripts\/cron\.mjs (.+)$/gm)].flatMap(m => m[1].trim().split(/\s+/));
  assert.ok(started.length >= 6); assert.deepEqual(started.filter(j => !(j in runner)), []);
  const pkg = JSON.parse(read('package.json'));
  for (const m of read('render.yaml').matchAll(/npm (?:run )?(start|[\w-]+:[\w:-]+)/g)) assert.ok(pkg.scripts[m[1]], m[1]);
});

// ---- The API description --------------------------------------------------------------------------------------
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
/** Handlers that are left out of the description on purpose, although their path is in it. */
const NOT_DESCRIBED = {'delete /api/readiness': 'clears the read limits of a test server; 404 anywhere else'};
/** Paths an API token can call and that are not described, with the reason. */
const SITE_ONLY = {
  '/api/ai/chat': 'the advisor on the website; it uses the plan’s daily AI allowance for a conversation kept in the page',
  '/api/scopes/{id}/contact-change': 'refuses everything but a fresh website session', '/api/scopes/{id}/esign': 'website session only',
  '/api/billing/cancel': 'website session only', '/api/billing/local/pay': 'the stand-in for a payment page, localhost only',
  '/api/payment-accounts/razorpay/connect': 'website session only', '/api/payment-accounts/razorpay/callback': 'where Razorpay sends the owner’s browser back',
  '/api/theme': 'website session only', '/api/unsaved-draft': 'website session only', '/api/events': 'website session only', '/api/events/{id}': 'website session only',
};
const description = async () => (await (await import('../../app/api/openapi/route.ts')).GET()).json();
const routes = () => sources(['app']).filter(f => f.endsWith('/route.ts')).map(f => ({file: f, path: f.replace(/^app|\/route\.ts$/g, '').replace(/\[(?:\.\.\.)?([^\]]+)\]/g, '{$1}')}));
const handlers = async file => { const m = await import('../../' + file); return METHODS.filter(k => typeof m[k.toUpperCase()] === 'function'); };

test('VSYS-02: every path and method in the API description has a handler, and every handler of those paths is described', async () => {
  const doc = await description(), files = new Map(routes().map(r => [r.path, r.file])), wrong = [];
  for (const [path, entry] of Object.entries(doc.paths)) {
    if (!files.has(path)) { wrong.push('no route: ' + path); continue; }
    const says = METHODS.filter(m => entry[m]), has = await handlers(files.get(path));
    for (const m of says) if (!has.includes(m)) wrong.push(`no handler: ${m} ${path}`);
    for (const m of has) if (!says.includes(m) && !(`${m} ${path}` in NOT_DESCRIBED)) wrong.push(`not described: ${m} ${path}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(Object.keys(doc.paths).length > 70);
});
test('VSYS-02: a path an API token can call is described, or listed with the reason why not', async () => {
  const doc = await description();
  const asks = routes().filter(r => /^\/api\//.test(r.path) && /\b(?:ownerAuth|owner|templateAccess|access)\(request/.test(read(r.file)));
  assert.ok(asks.length > 40);
  assert.deepEqual(asks.map(r => r.path).filter(p => !doc.paths[p] && !(p in SITE_ONLY)), []);
  assert.deepEqual(Object.keys(SITE_ONLY).filter(p => doc.paths[p] || !asks.some(r => r.path === p)), [], 'an exception that is not needed any more');
});
test('VSYS-02: every reference in the API description leads somewhere, and what it says a body may hold is what the route takes', async () => {
  const doc = await description(), {z} = await import('zod');
  for (const m of JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/([^"]+)"/g)) assert.ok(doc.components.schemas[m[1]], m[1]);
  const body = (path, method) => { const s = doc.paths[path][method].requestBody.content['application/json'].schema; return s.$ref ? doc.components.schemas[s.$ref.split('/').at(-1)] : s; };
  const {invoiceRequestSchema} = await import('../../lib/invoice.ts'), {pointSchema, pointReplySchema, keptSchema} = await import('../../lib/side-record.ts'), {OWNER_KINDS} = await import('../../lib/ledger.ts');
  const takes = schema => Object.keys(z.toJSONSchema(schema, {io: 'input', unrepresentable: 'any'}).properties).sort();
  const invoice = body('/api/scopes/{id}/invoices', 'post');
  assert.deepEqual(Object.keys(invoice.properties).sort(), takes(invoiceRequestSchema));
  assert.match(invoice.properties.amount.description, /Taxable value/);
  assert.doesNotMatch(doc.paths['/api/scopes/{id}/invoices'].post.summary, /amount includes tax/);
  assert.deepEqual(doc.paths['/api/scopes/{id}/dispute-pack'].get.parameters.find(p => p.name === 'variant').schema.enum, ['standard', 'msmed', 'consumer']);
  const {SidePoint, SideReply, SideKept} = doc.components.schemas;
  assert.deepEqual([SidePoint, SideReply, SideKept].map(s => Object.keys(s.properties).sort()), [pointSchema, pointReplySchema, keptSchema].map(takes));
  assert.deepEqual(body('/api/scopes/{id}/ledger', 'post').properties.kind.enum, [...OWNER_KINDS]);
  assert.match(doc.paths['/api/mail/events/{provider}'].post.summary, /SES via SNS: \?token=SCOPEFLOW_SES_WEBHOOK_TOKEN/); // INF-07
});
test('TST-02: the payment stand-ins refuse what Razorpay and Stripe refuse', async () => {
  const {startDoubles} = await import('../support/ws-04-doubles.mjs'), D = await startDoubles();
  const basic = pair => 'Basic ' + Buffer.from(pair).toString('base64'), rzp = basic('rzp_test_abc123:secret'), sk = 'Bearer sk_test_abc123';
  const post = async (path, body, headers) => { const r = await fetch(D.base + path, {method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body)}); return {status: r.status, data: await r.json()}; };
  try {
    const order = {amount: 50000, currency: 'INR', receipt: 'r1', notes: {}};
    for (const auth of [undefined, 'Basic x', basic('rzp_test_abc123:'), basic('rzp_test_badkey00:bad'), basic('someone:else'), 'Bearer made-up']) assert.equal((await post('/razorpay/v1/orders', order, auth ? {Authorization: auth} : {})).status, 401, String(auth));
    for (const bad of [{amount: 99}, {amount: 500.5}, {amount: '500'}, {currency: 'rupee'}, {receipt: 'x'.repeat(41)}]) assert.equal((await post('/razorpay/v1/orders', {...order, ...bad}, {Authorization: rzp})).status, 400, JSON.stringify(bad));
    const made = await post('/razorpay/v1/orders', order, {Authorization: rzp}), paid = D.capture(made.data.id), refund = '/razorpay/v1/payments/' + paid.id + '/refund', once = {Authorization: rzp, 'X-Razorpay-Idempotency': 'k1'};
    const first = await post(refund, {amount: 20000}, once);
    assert.equal((await post(refund, {amount: 20000}, once)).data.id, first.data.id);
    assert.equal((await post(refund, {amount: 30000}, once)).status, 400, 'the same key for another refund');
    assert.equal((await post(refund, {amount: 30001}, {Authorization: rzp})).status, 400);

    const form = (over = {}) => new URLSearchParams({'line_items[0][price_data][unit_amount]': '5000', 'line_items[0][price_data][currency]': 'eur', success_url: 'https://x.test/', ...over}).toString();
    for (const auth of [undefined, 'Bearer pk_test_abc123', 'Bearer rk_test_badkey00']) assert.equal((await post('/stripe/v1/checkout/sessions', form(), auth ? {Authorization: auth} : {})).status, 401, String(auth));
    assert.equal((await post('/stripe/v1/checkout/sessions', form({'line_items[0][price_data][unit_amount]': '50.5'}), {Authorization: sk})).status, 400);
    const key = {Authorization: sk, 'Idempotency-Key': 's1'}, session = await post('/stripe/v1/checkout/sessions', form(), key);
    assert.equal((await post('/stripe/v1/checkout/sessions', form(), key)).data.id, session.data.id);
    assert.equal((await post('/stripe/v1/checkout/sessions', form({success_url: 'https://y.test/'}), key)).data.error.type, 'idempotency_error');
    const {payment_intent} = D.payStripe(session.data.id), back = amount => new URLSearchParams({payment_intent, amount}).toString();
    assert.equal((await post('/stripe/v1/refunds', back('3000'), {Authorization: sk})).status, 200);
    assert.equal((await post('/stripe/v1/refunds', back('2001'), {Authorization: sk})).status, 400, 'more than was paid');
    assert.equal((await post(`/stripe/v1/checkout/sessions/${session.data.id}/expire`, '', {Authorization: sk})).status, 400, 'a paid session cannot be expired');

    const app = {client_id: 'partner_client_test', client_secret: 'partner_secret_test'};
    assert.equal((await post('/oauth/token', {...app, grant_type: 'refresh_token', refresh_token: 'made-up'}, {})).status, 400);
    assert.equal((await post('/oauth/token', {...app, grant_type: 'authorization_code', code: 'good-code'}, {})).status, 400, 'without the redirect address');
    assert.equal((await post('/oauth/revoke', {token: 't', token_type_hint: 'access_token'}, {})).status, 400, 'without the app’s own credentials');
  } finally { await D.close(); }
});
test('LEFT-2: what is still an advance is what was neither invoiced nor given back', async () => {
  const {unadjustedAdvances} = await import('../../lib/invoice-cap.ts');
  const docs = (amount, taxable, refunded, used) => ({credits: [], tdsCredits: [], acceptances: [], vouchers: [{seq: 1, number: 'RV-0001', ledger_seq: 1, amount, taxable, issued: '2026-10-01', content: {currency: 'INR'}, refunded}], invoices: used ? [{row: {seq: 1, currency: 'INR'}, content: {advance: {vouchers: [used]}}, total: 1, credited: 0}] : []});
  assert.deepEqual(unadjustedAdvances(docs(59000, 50000, 59000)), []);
  assert.deepEqual(unadjustedAdvances(docs(59000, 50000, 23600)).map(a => [a.taxable, a.tax, a.total]), [[30000, 5400, 35400]]);
  fc.assert(fc.property(fc.integer({min: 1, max: 10_000_000}), fc.nat(100), fc.nat(10_000_000), fc.nat(10_000_000), (amount, pct, back, spent) => {
    const taxable = Math.round(amount * 100 / (100 + pct)), use = Math.min(spent, amount), used = {seq: 1, total: use, taxable: Math.round(taxable * use / amount), tax: 0}, refunded = Math.min(back, amount);
    const left = unadjustedAdvances(docs(amount, taxable, refunded, use ? used : null)), want = Math.max(0, amount - use - refunded);
    if (!want) return left.length === 0;
    return left[0].total === want && left[0].taxable >= 0 && left[0].tax >= 0 && left[0].taxable + left[0].tax === want;
  }));
});
test('LEFT-2: a refund that names no payment comes off the money received before it, not off a later payment', async () => {
  const {allocate} = await import('../../lib/invoice-status.ts'), date = '2026-10-01';
  const r = allocate({payments: [{seq: 1, amount: 59000, date}, {seq: 3, amount: -59000, date}, {seq: 5, amount: 118000, date}], receiptVouchers: [{seq: 1, payment_seq: 1, total: 59000}], invoices: [{seq: 1, issued: date, due: date, total: 118000, credited: 0, tds: 0}], today: '2026-10-20'});
  assert.deepEqual([r.receipt_vouchers[0].covered, r.invoices[0].open, r.invoices[0].status, r.unapplied], [0, 0, 'paid', 0]);
});
test('TST-02: unsigned tokens of the sign-in stand-in are refused unless the server’s own address is localhost', async () => {
  const {emulatorMisused, verifyIdToken} = await import('../../lib/auth/firebase-admin.ts'), host = {FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:1'};
  for (const APP_URL of [undefined, '', 'nonsense', 'https://contractlock.ai.studio', 'https://localhost.evil.example']) assert.equal(emulatorMisused({...host, APP_URL}), true, String(APP_URL));
  assert.equal(emulatorMisused({...host, APP_URL: 'http://localhost:5173'}), false);
  assert.equal(emulatorMisused({APP_URL: 'https://contractlock.ai.studio'}), false);
  const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url'), {projectId} = JSON.parse(read('firebase-applet-config.json')), now = Math.floor(Date.now() / 1000);
  const token = `${b64({alg: 'none', typ: 'JWT'})}.${b64({iss: 'https://securetoken.google.com/' + projectId, aud: projectId, iat: now, exp: now + 3600, auth_time: now, sub: 'u1', email: 'a@example.test', email_verified: true})}.`;
  const kept = {...process.env}, quiet = console.error;
  try { console.error = () => {}; Object.assign(process.env, host, {APP_URL: 'https://contractlock.ai.studio'}); assert.equal(await verifyIdToken(token), null); }
  finally { console.error = quiet; for (const k of ['FIREBASE_AUTH_EMULATOR_HOST', 'APP_URL']) if (kept[k] === undefined) delete process.env[k]; else process.env[k] = kept[k]; }
});
