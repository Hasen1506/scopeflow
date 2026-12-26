'use client';
import {initializeApp} from 'firebase/app';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, GoogleAuthProvider, inMemoryPersistence, initializeAuth, browserPopupRedirectResolver,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updateProfile, type User,
} from 'firebase/auth';
import config from '@/firebase-applet-config.json';

// Loaded on the sign-in pages only. Firebase proves who the person is; the resulting ID token is
// exchanged at once for the app's HttpOnly session and Firebase's own login is dropped (in-memory
// persistence), so no long-lived credential is left where a script could read it.
const auth = initializeAuth(initializeApp(config), {persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver});
const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR;
if (emulator && ['localhost', '127.0.0.1'].includes(location.hostname)) connectAuthEmulator(auth, emulator, {disableWarnings: true});
// Earlier versions kept a refresh token in IndexedDB.
try { indexedDB.deleteDatabase('firebaseLocalStorageDb'); } catch { /* storage unavailable */ }

const back = (path: string) => ({url: location.origin + path});
async function exchange(user: User) {
  const r = await fetch('/api/auth/session', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({idToken: await user.getIdToken(true)})});
  const data = await r.json().catch(() => ({})) as {error?: string; code?: string};
  await signOut(auth).catch(() => {});
  if (!r.ok) throw Object.assign(new Error(data.error ?? ''), {status: r.status, code: data.code});
}
export async function withGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  await exchange((await signInWithPopup(auth, provider)).user);
}
export async function withEmail(email: string, password: string) {
  await exchange((await signInWithEmailAndPassword(auth, email, password)).user);
}
/** Creates the login, sends the confirmation email (best effort) and signs in. */
export async function createWithEmail(name: string, email: string, password: string) {
  const {user} = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, {displayName: name}).catch(() => {});
  await sendEmailVerification(user, back('/auth/sign-in?confirmed=1')).catch(() => {});
  await exchange(user);
}
export async function resendConfirmation(email: string, password: string) {
  const {user} = await signInWithEmailAndPassword(auth, email, password);
  if (!user.emailVerified) await sendEmailVerification(user, back('/auth/sign-in?confirmed=1'));
  await exchange(user);
  return user.emailVerified;
}
export async function sendReset(email: string) {
  await sendPasswordResetEmail(auth, email, back('/auth/sign-in'));
}
