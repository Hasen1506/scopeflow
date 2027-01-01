// The stricter rules chosen after the audit of 29 December 2026, without a server (tests/ws-audit-dec29-stricter.mjs has the rest).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {readFileSync} from 'node:fs';
import {beforeRetainer} from '../../lib/retainer.ts';
import {effectiveRetentionDays, enterpriseRetention, keepsLess} from '../../lib/settings.ts';
import {sayOwnerError} from '../../lib/i18n/owner-errors.ts';

const src = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
test('LEFT-4: months from the one of the approval on may be started, and none before it', () => {
  assert.equal(beforeRetainer('2026-12', '2026-12-29'), null); assert.equal(beforeRetainer('2027-01', '2026-12-29'), null);
  assert.equal(beforeRetainer('2026-12', null), null);
  for (const m of ['2026-11', '2025-12', '2019-01']) assert.match(beforeRetainer(m, '2026-12-01'), new RegExp(`in 2026-12, so ${m} cannot be started`));
  for (const lang of ['hi', 'ta', 'ar']) { const said = sayOwnerError(beforeRetainer('2026-11', '2026-12-01'), lang); assert.match(said, /2026-12.*2026-11/); assert.doesNotMatch(said, /cannot be started/); }
});
test('SEC-10: a period keeps less only when it ends sooner; no period keeps longest', () => {
  assert.deepEqual([keepsLess(180, 180), keepsLess(180, 181), keepsLess(180, 179), keepsLess(null, 3650), keepsLess(1, null), keepsLess(null, null)], [false, false, true, true, false, false]);
  const p = fc.option(fc.integer({min: 1, max: 3650}), {nil: null});
  fc.assert(fc.property(p, p, (a, b) => { if (keepsLess(a, b)) assert.equal(keepsLess(b, a), false); else if (a !== b) assert.equal(keepsLess(b, a), true); }));
});
test('SEC-10: starting Enterprise shortens what a server that keeps details longer would keep', () => {
  assert.deepEqual([enterpriseRetention(null), enterpriseRetention(10), enterpriseRetention(400)], [180, 30, 400]);
  const kept = env => effectiveRetentionDays({context_retention_days: null}, env);
  assert.equal(keepsLess(kept({SCOPEFLOW_CONTEXT_RETENTION_DAYS: 'keep'}), enterpriseRetention(null)), true);
  assert.equal(keepsLess(kept({SCOPEFLOW_CONTEXT_RETENTION_DAYS: '365'}), enterpriseRetention(null)), true);
  assert.equal(keepsLess(kept({}), enterpriseRetention(null)), false);
  for (const route of ['app/api/workspace/mode/route.ts', 'app/api/profile/onboarding/route.ts']) assert.match(src(route), /auth\.via !== 'session'[\s\S]{0,420}return websiteOnly\(\)/, route);
});
test('REC-23: no switch turns the proof off again', () => {
  for (const file of ['app/api/review/[token]/change-order/route.ts', '.env.example', 'render.yaml']) assert.doesNotMatch(src(file), /SCOPEFLOW_CO_PROOF/, file);
});
