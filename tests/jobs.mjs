// The scheduled work the app does itself: POST /api/jobs/tick (lib/jobs/index.ts). Local-only.
import {test, before} from 'node:test';
import assert from 'node:assert/strict';
import {localSql} from './support/local.mjs';

const base = process.env.SCOPEFLOW_TEST_URL || 'http://localhost:5173';
assert.equal(new URL(base).hostname, 'localhost', 'Local fixtures only.');
const token = process.env.SCOPEFLOW_ADMIN_TOKEN || process.env.SCOPEFLOW_CRON_SECRET;
const rows = command => localSql(command)[0].results;
const tick = (headers = {}) => fetch(base + '/api/jobs/tick', {method: 'POST', headers});
const operator = () => tick({Authorization: 'Bearer ' + token}).then(async r => ({status: r.status, ran: (await r.json()).ran}));
const ALL = ['analytics', 'check-models', 'heads', 'housekeeping', 'notify', 'reconcile', 'reminders', 'retention'];

before(() => { assert.ok(token, 'The test server has an operator token.'); localSql('DELETE FROM scopeflow.cron_runs'); });

test('everything due runs once, also when many callers ask at the same moment', async () => {
  const answers = await Promise.all(Array.from({length: 6}, operator));
  assert.ok(answers.every(a => a.status === 200));
  const ran = answers.flatMap(a => a.ran);
  assert.deepEqual(ran.map(r => r.job).sort(), ALL, 'each job exactly once');
  assert.deepEqual(ran.filter(r => r.status !== 'ok'), []);
  assert.deepEqual(rows("SELECT job, status FROM scopeflow.cron_runs ORDER BY job").map(r => `${r.job} ${r.status}`), ALL.map(j => j + ' ok'));
  assert.deepEqual((await operator()).ran, [], 'nothing is due any more');
});

test('a job runs again after its interval; a failed one after an hour, not at once', async () => {
  const ago = minutes => new Date(Date.now() - minutes * 60_000).toISOString();
  localSql(`UPDATE scopeflow.cron_runs SET started='${ago(11)}' WHERE job='notify'`);
  localSql(`UPDATE scopeflow.cron_runs SET started='${ago(30)}', status='failed' WHERE job='retention'`);
  localSql(`UPDATE scopeflow.cron_runs SET started='${ago(61)}', status='failed' WHERE job='housekeeping'`);
  // Left as running by a server that died.
  localSql(`UPDATE scopeflow.cron_runs SET started='${ago(61)}', status='running' WHERE job='analytics'`);
  assert.deepEqual((await operator()).ran.map(r => r.job).sort(), ['analytics', 'housekeeping', 'notify']);
});

test('yesterday\'s signed list of records is published by it', async () => {
  const day = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const r = await fetch(`${base}/api/heads/${day}`);
  assert.equal(r.status, 200);
  assert.match((await r.json()).signature ?? '', /^[a-f0-9]{16}\./);
});

test('anyone may ask, nobody else learns anything, and another site cannot', async () => {
  const r = await tick();
  assert.equal(r.status, 204);
  assert.equal(await r.text(), '');
  assert.equal((await tick({Origin: 'https://evil.example'})).status, 403);
  assert.equal((await tick({Authorization: 'Bearer wrong-token-wrong-token'})).status, 204);
});
