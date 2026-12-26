import {expect, type APIRequestContext} from '@playwright/test';
// @ts-expect-error -- plain JavaScript helper shared with the node suites
import {firebaseToken} from '../support/local.mjs';

/** Signs `who` in through the API (the account is created when needed); the session cookie lands in the context's cookie jar. */
export async function signInApi(request: APIRequestContext, baseURL: string, who: {email: string; name?: string; password?: string; verified?: boolean}) {
  const idToken = await firebaseToken(who.email, who.password ?? 'Fictional-password-123', {name: who.name ?? 'TEST Owner', verified: who.verified ?? true});
  const r = await request.post('/api/auth/session', {headers: {Origin: baseURL}, data: {idToken}});
  expect(r.status(), await r.text()).toBe(200);
}
