import 'server-only';
import {getApps, initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import firebaseConfig from '@/firebase-applet-config.json';
import {configuredOrigin} from '@/lib/origin';
import type {Identity} from './session';

/**
 * With FIREBASE_AUTH_EMULATOR_HOST set, firebase-admin accepts UNSIGNED tokens. That is only ever
 * right for the local test double, so anything but a localhost APP_URL refuses to verify at all.
 */
export function emulatorMisused(env: Record<string, string | undefined> = process.env) {
  if (!env.FIREBASE_AUTH_EMULATOR_HOST) return false;
  const origin = configuredOrigin(env);
  return !origin || !['localhost', '127.0.0.1'].includes(new URL(origin).hostname);
}

const MAX_SIGN_IN_AGE_S = 600;
const auth = () => getAuth(getApps()[0] ?? initializeApp({projectId: firebaseConfig.projectId}));

/** Who an ID token belongs to, or null when it is not a valid, current token of this Firebase project. */
export async function verifyIdToken(idToken: string): Promise<Identity | null> {
  if (emulatorMisused()) { console.error('Sign-in refused: FIREBASE_AUTH_EMULATOR_HOST is set but APP_URL is not localhost.'); return null; }
  try {
    const t = await auth().verifyIdToken(idToken);
    if (!t.uid || !t.email) return null;
    // Only a sign-in that just happened starts a session: a copied or refreshed token does not.
    if (Date.now() / 1000 - t.auth_time > MAX_SIGN_IN_AGE_S) return null;
    return {uid: t.uid, email: t.email, emailVerified: t.email_verified === true, displayName: String(t.name || t.email.split('@')[0])};
  } catch { return null; }
}

/** Deletes the login itself. False when the server has no permission to (the page then tries from the browser). */
export async function deleteLogin(uid: string): Promise<boolean> {
  if (emulatorMisused()) return false;
  try { await auth().deleteUser(uid); return true; } catch { return false; }
}
