/**
 * Vendor chat / proposal access regressions found in the 2026-12-20 audit.
 *
 *   firebase emulators:exec --only firestore \
 *     "cd functions && FIRESTORE_RULES_TEST=1 npx vitest run test/vendorChatAccess.rules.test.ts"
 */
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const COL = 'artifacts/savetheday-production/vendorInquiries';
const V = 'vendor-v';
const C = 'couple-c';
const X = 'random-x';
const pair = (a: string, b: string) => [a, b].sort().join('__');
const skip = process.env.FIRESTORE_RULES_TEST !== '1';
let env: RulesTestEnvironment;

if (!skip) setLogLevel('error');

const newThread = (vendorUid: string, coupleUid: string, vendorName: string) => ({
  vendorUid, coupleUid, vendorName, coupleName: '', eventId: '',
  lastMessageAt: serverTimestamp(), lastMessagePreview: '',
  coupleUnread: 0, vendorUnread: 0, createdAt: serverTimestamp(),
});

beforeAll(async () => {
  if (skip) return;
  const rules = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
  env = await initializeTestEnvironment({ projectId: 'std-vendor-chat', firestore: { rules } });
});

afterAll(async () => {
  if (!skip) await env.cleanup();
});

beforeEach(async () => {
  if (skip) return;
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `vendors/${V}`), { name: 'Sample Vendor', planTier: 'pro' });
    await setDoc(doc(db, `${COL}/${pair(V, C)}`), {
      vendorUid: V, coupleUid: C, vendorName: 'Sample Vendor', coupleName: 'Sample Couple',
      eventId: 'e1', lastMessagePreview: 'hello', coupleUnread: 0, vendorUnread: 1, createdAt: new Date(),
    });
    await setDoc(doc(db, 'proposals/p1'), { vendorUid: V, coupleUid: C, message: 'quote' });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).firestore();

describe.skipIf(skip)('opening threads', () => {
  it('an account with no vendor profile cannot open a thread as a vendor', async () => {
    await assertFails(setDoc(doc(as(X), `${COL}/${pair(X, C)}`), newThread(X, C, 'Some Hotel')));
  });

  it('a registered vendor and a couple can open threads', async () => {
    await assertSucceeds(setDoc(doc(as(V), `${COL}/${pair(V, 'couple-2')}`), newThread(V, 'couple-2', 'Sample Vendor')));
    await assertSucceeds(setDoc(doc(as(C), `${COL}/${pair('vendor-2', C)}`), newThread('vendor-2', C, 'Other')));
  });
});

describe.skipIf(skip)('existing threads', () => {
  it('each side may only rename itself', async () => {
    await assertFails(updateDoc(doc(as(V), `${COL}/${pair(V, C)}`), { coupleName: 'x' }));
    await assertFails(updateDoc(doc(as(V), `${COL}/${pair(V, C)}`), { eventId: '' }));
    await assertFails(updateDoc(doc(as(C), `${COL}/${pair(V, C)}`), { vendorName: 'x' }));
    await assertSucceeds(updateDoc(doc(as(V), `${COL}/${pair(V, C)}`), { vendorName: 'Sample Vendor' }));
    await assertSucceeds(updateDoc(doc(as(C), `${COL}/${pair(V, C)}`), { coupleName: 'Sample Couple', eventId: 'e1' }));
  });

  it('sending still works for both sides', async () => {
    const c = as(C);
    await assertSucceeds(addDoc(collection(c, `${COL}/${pair(V, C)}/messages`), { senderUid: C, senderRole: 'couple', text: 'hi', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(c, `${COL}/${pair(V, C)}`), { lastMessageAt: serverTimestamp(), lastMessagePreview: 'hi', coupleUnread: 0, vendorUnread: increment(1) }));
    const v = as(V);
    await assertSucceeds(addDoc(collection(v, `${COL}/${pair(V, C)}/messages`), { senderUid: V, senderRole: 'vendor', text: 'hi', createdAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(v, `${COL}/${pair(V, C)}`), { lastMessageAt: serverTimestamp(), lastMessagePreview: 'hi', vendorUnread: 0, coupleUnread: increment(1) }));
    await assertSucceeds(getDocs(query(collection(v, COL), where('vendorUid', '==', V))));
  });

  it('neither side can delete the shared thread; strangers cannot read it', async () => {
    await assertFails(deleteDoc(doc(as(V), `${COL}/${pair(V, C)}`)));
    await assertFails(deleteDoc(doc(as(C), `${COL}/${pair(V, C)}`)));
    await assertFails(getDoc(doc(as(X), `${COL}/${pair(V, C)}`)));
    await assertFails(getDocs(collection(as(X), `${COL}/${pair(V, C)}/messages`)));
  });
});

describe.skipIf(skip)('proposals', () => {
  it('clients cannot create proposals directly (submitProposal callable only)', async () => {
    await assertFails(setDoc(doc(as(X), 'proposals/px'), { vendorUid: X, coupleUid: C, message: 'q' }));
    await assertFails(setDoc(doc(as(V), 'proposals/pv'), { vendorUid: V, coupleUid: C, message: 'q' }));
  });

  it('only the vendor can edit their quote text', async () => {
    await assertFails(updateDoc(doc(as(C), 'proposals/p1'), { message: 'changed' }));
    await assertSucceeds(updateDoc(doc(as(V), 'proposals/p1'), { message: 'changed' }));
    await assertSucceeds(getDocs(query(collection(as(C), 'proposals'), where('coupleUid', '==', C))));
  });
});
