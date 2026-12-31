#!/usr/bin/env node
// Asks the live app to do whatever scheduled work is due (.github/workflows/cron.yml, once an hour).
//
//   SCOPEFLOW_APP_URL  the app's public address (repository variable); without it the published address is called.
//   TOKEN              optional operator token. Sent only to the address the owner configured, never to the
//                      fallback and never to an address an answer names.
//
// An app that is reached on another host than its own APP_URL answers 421 with `canonical_url`. That address
// is followed once, without the token, when it can only be the same service: https, this very path, and either
// the published address or a Cloud Run one (*.run.app), where the app is hosted.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const PUBLISHED = 'https://contractlock.ai.studio';
const TICK = '/api/jobs/tick';
const PASSING = new Set([0, 408, 429, 500, 502, 503, 504]);
const WHERE = 'GitHub → Settings → Secrets and variables → Actions';

/** The address a 421 names, when it may be followed; else null. */
export function sameService(canonical) {
  let url; try { url = new URL(canonical); } catch { return null; }
  const own = url.origin === PUBLISHED || (url.hostname.endsWith('.run.app') && !url.port);
  return url.protocol === 'https:' && own && !url.username && !url.password && url.pathname === TICK && !url.search ? url.origin : null;
}

async function call(origin, token, {fetchImpl, wait}) {
  for (let tries = 0; ; tries++) {
    let status = 0, text = '';
    try {
      const res = await fetchImpl(origin + TICK, {method: 'POST', redirect: 'manual', headers: token ? {Authorization: 'Bearer ' + token} : {}, signal: AbortSignal.timeout(150_000)});
      status = res.status; text = (await res.text()).slice(0, 4000);
    } catch (e) { text = e instanceof Error ? e.message : String(e); }
    if (!PASSING.has(status) || tries === 2) return {status, text};
    await wait(5000 * (tries + 1));
  }
}

/** Calls the app; `ok` says whether the work was asked for, `lines` is what the workflow prints. */
export async function tick(env = process.env, {fetchImpl = fetch, wait = ms => new Promise(r => setTimeout(r, ms))} = {}) {
  const lines = [], named = env.SCOPEFLOW_APP_URL?.trim(), token = env.TOKEN?.trim();
  let origin = PUBLISHED;
  if (named) {
    try { const u = new URL(named); if (u.protocol !== 'https:' || u.username || u.password) throw 0; origin = u.origin; } catch {
      return {ok: false, lines: [`::error title=Scheduled jobs failed::The repository variable SCOPEFLOW_APP_URL is not an https address. Set it to the app's address, for example ${PUBLISHED} (${WHERE} → Variables).`]};
    }
  } else if (token) lines.push(`::notice::The operator token was not sent, because the repository variable SCOPEFLOW_APP_URL is not set (${WHERE} → Variables).`);
  let answer = await call(origin, named ? token : '', {fetchImpl, wait});
  lines.push(`HTTP ${answer.status} from ${origin}`);
  if (answer.status === 421) {
    let canonical = ''; try { canonical = String(JSON.parse(answer.text).canonical_url ?? ''); } catch { /* not our answer */ }
    let says = null; try { says = new URL(canonical).origin; } catch { /* none named */ }
    const next = sameService(canonical);
    const fix = `Set the repository variable SCOPEFLOW_APP_URL to the address in the app's own APP_URL setting${says ? ` (it says ${says})` : ''}: ${WHERE} → Variables. Or set APP_URL on the service to ${origin} and publish again.`;
    if (!next || next === origin) return {ok: false, lines: [...lines, `::error title=Scheduled jobs failed::The app at ${origin} says that this is not its address. ${fix}`]};
    answer = await call(next, '', {fetchImpl, wait});
    lines.push(`HTTP ${answer.status} from ${next}`, `::warning title=Address of the app::The app at ${origin} says that its address is ${next}, so that one was called. ${fix}`);
  }
  if (answer.text && answer.status !== 421) lines.push(answer.text.replace(/::/g, ': :')); // no workflow commands out of an answer
  if (answer.status >= 200 && answer.status < 300) {
    let ran = []; try { const j = JSON.parse(answer.text); if (Array.isArray(j?.ran)) ran = j.ran; } catch { /* 204 or non-JSON */ }
    const bad = ran.filter(r => r?.status === 'failed').map(r => String(r.job ?? 'unknown'));
    if (bad.length) return {ok: false, lines: [...lines, `::error title=Scheduled jobs failed::Job(s) failed: ${bad.join(', ')}.`]};
    return {ok: true, lines};
  }
  if (answer.status === 404) return {ok: false, lines: [...lines, '::error title=Scheduled jobs failed::HTTP 404. The app at this address has no /api/jobs/tick: publish the latest version, or correct SCOPEFLOW_APP_URL.']};
  const why = {
    0: 'The app did not answer. Check that it is running and that the address is right.',
    503: 'The app is not set up: its APP_URL setting must hold its public address.',
  }[answer.status] ?? (answer.status >= 300 && answer.status < 400 ? 'The address leads elsewhere: set the repository variable SCOPEFLOW_APP_URL to where the app really is.' : 'The answer above says why.');
  return {ok: false, lines: [...lines, `::error title=Scheduled jobs failed::HTTP ${answer.status}. ${why}`]};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {ok, lines} = await tick();
  console.log(lines.join('\n'));
  process.exit(ok ? 0 : 1);
}
