/**
 * Helper / vendor access regressions found in the 2026-12-20 audit.
 *
 *   - a revoked helper loses their assigned tasks, task comments and
 *     status history (and cannot change task status)
 *   - vendors and helpers cannot post comments or status updates under
 *     another role (e.g. as the couple)
 *   - a budget-only helper can list tasks for the budget tab
 *   - the client paths that already worked keep working
 *
 *   firebase emulators:exec --only firestore \
 *     "cd functions && FIRESTORE_RULES_TEST=1 npx vitest run test/helperVendorAccess.rules.test.ts"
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
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const APP = 'artifacts/savetheday-production';
const OWNER = 'owner-o';
const EVENT = 'event-e';
const VENDOR = 'vendor-v';
const EV = `${APP}/users/${OWNER}/events/${EVENT}`;
const skip = process.env.FIRESTORE_RULES_TEST !== '1';
let env: RulesTestEnvironment;

if (!skip) setLogLevel('error');

const helperDoc = (uid: string, perms: Record<string, boolean>, status = 'active') =>
  [`${APP}/users/${OWNER}/helpers/${uid}`, { status, eventId: EVENT, perms, ownerUid: OWNER }] as const;

beforeAll(async () => {
  if (skip) return;
  const rules = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
  env = await initializeTestEnvironment({ projectId: 'std-helper-vendor', firestore: { rules } });
});

afterAll(async () => {
  if (!skip) await env.cleanup();
});

beforeEach(async () => {
  if (skip) return;
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, EV), { name: 'sample', _ownerUid: OWNER });
    for (const [path, data] of [
      helperDoc('h-check', { canViewChecklist: true }),
      helperDoc('h-budget', { canViewBudget: true }),
      helperDoc('h-scan', { canScan: true }),
      helperDoc('h-upload', { canUploadPhotos: true }),
      helperDoc('h-revoked', { canViewChecklist: true }, 'revoked'),
    ]) {
      await setDoc(doc(db, path), data);
    }
    await setDoc(doc(db, `${EV}/tasks/t-check`), { title: 'a', eventId: EVENT, assignedHelperUid: 'h-check', status: 'todo', estimatedCost: 100 });
    await setDoc(doc(db, `${EV}/tasks/t-revoked`), { title: 'b', eventId: EVENT, assignedHelperUid: 'h-revoked', status: 'todo' });
    await setDoc(doc(db, `${EV}/tasks/t-revoked/comments/c1`), { authorUid: OWNER, authorRole: 'owner', text: 'x', createdAt: 1 });
    await setDoc(doc(db, `${EV}/tasks/t-revoked/statusUpdates/s1`), { byUid: OWNER, byRole: 'owner', fromStatus: 'todo', toStatus: 'todo', createdAt: 1 });
    await setDoc(doc(db, `${EV}/tasks/t-vendor`), { title: 'c', eventId: EVENT, assignedVendorUid: VENDOR, status: 'done', isCompleted: true });
    await setDoc(doc(db, `${EV}/photos/mine`), { url: 'https://x', uploaderId: 'h-upload', uploaderName: 'h', createdAt: 1, uploadAuthUid: 'h-upload' });
    await setDoc(doc(db, `${EV}/photos/guest`), { url: 'https://x', uploaderId: 'g', uploaderName: 'g', createdAt: 1, uploadAuthUid: 'guest-1' });
    await setDoc(doc(db, `${EV}/rundown/r1`), { title: 'r', startTime: '10:00', assignedVendorUid: VENDOR, notes: 'n' });
  });
});

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.test` }).firestore();
const comment = (uid: string, role: string, extra: Record<string, unknown> = {}) => ({
  authorUid: uid, authorRole: role, authorName: 'x', text: 'hi', createdAt: 1,
  parentAssignedVendorUid: null, parentAssignedHelperUid: null, ...extra,
});
const statusUpdate = (uid: string, role: string) => ({ byUid: uid, byRole: role, fromStatus: 'todo', toStatus: 'done', createdAt: 1 });
const helperStatus = (uid: string) => ({ status: 'done', statusUpdatedAt: 1, statusUpdatedByUid: uid, statusUpdatedByRole: 'helper' });

describe.skipIf(skip)('revoked helper', () => {
  it('loses the tasks assigned to them', async () => {
    const db = as('h-revoked');
    await assertFails(getDoc(doc(db, `${EV}/tasks/t-revoked`)));
    await assertFails(getDocs(query(collection(db, `${EV}/tasks`), where('assignedHelperUid', '==', 'h-revoked'))));
    await assertFails(getDocs(query(collectionGroup(db, 'tasks'), where('assignedHelperUid', '==', 'h-revoked'))));
    await assertFails(updateDoc(doc(db, `${EV}/tasks/t-revoked`), helperStatus('h-revoked')));
    await assertFails(getDocs(collection(db, `${EV}/tasks/t-revoked/comments`)));
    await assertFails(getDocs(collection(db, `${EV}/tasks/t-revoked/statusUpdates`)));
  });

  it('an active helper still reads and updates their task', async () => {
    const db = as('h-check');
    await assertSucceeds(getDocs(query(collection(db, `${EV}/tasks`), where('assignedHelperUid', '==', 'h-check'))));
    await assertSucceeds(updateDoc(doc(db, `${EV}/tasks/t-check`), helperStatus('h-check')));
    await assertSucceeds(addDoc(collection(db, `${EV}/tasks/t-check/statusUpdates`), statusUpdate('h-check', 'helper')));
    await assertSucceeds(addDoc(collection(db, `${EV}/tasks/t-check/comments`), comment('h-check', 'helper')));
  });
});

describe.skipIf(skip)('comment and status roles match the writer', () => {
  it('helper cannot post as the couple or a vendor', async () => {
    const db = as('h-check');
    await assertFails(addDoc(collection(db, `${EV}/tasks/t-check/comments`), comment('h-check', 'owner')));
    await assertFails(addDoc(collection(db, `${EV}/tasks/t-check/statusUpdates`), statusUpdate('h-check', 'owner')));
    await assertFails(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment('h-check', 'owner', { parentAssignedHelperUid: 'h-check' })));
    await assertFails(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment('h-check', 'vendor', { parentAssignedHelperUid: 'h-check' })));
    await assertSucceeds(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment('h-check', 'helper', { parentAssignedHelperUid: 'h-check' })));
  });

  it('vendor cannot post as the couple', async () => {
    const db = as(VENDOR);
    await assertFails(addDoc(collection(db, `${EV}/tasks/t-vendor/comments`), comment(VENDOR, 'owner')));
    await assertFails(addDoc(collection(db, `${EV}/tasks/t-vendor/statusUpdates`), statusUpdate(VENDOR, 'owner')));
    await assertFails(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment(VENDOR, 'owner', { parentAssignedVendorUid: VENDOR })));
    await assertSucceeds(addDoc(collection(db, `${EV}/tasks/t-vendor/comments`), comment(VENDOR, 'vendor')));
    await assertSucceeds(addDoc(collection(db, `${EV}/tasks/t-vendor/statusUpdates`), statusUpdate(VENDOR, 'vendor')));
    await assertSucceeds(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment(VENDOR, 'vendor', { parentAssignedVendorUid: VENDOR })));
  });

  it('the couple can still comment', async () => {
    const db = as(OWNER);
    await assertSucceeds(addDoc(collection(db, `${EV}/rundown/r1/comments`), comment(OWNER, 'owner', { parentAssignedVendorUid: VENDOR })));
    await assertSucceeds(addDoc(collection(db, `${EV}/tasks/t-check/comments`), comment(OWNER, 'owner')));
  });
});

describe.skipIf(skip)('helper tabs', () => {
  it('budget-only helper can list tasks; scan-only helper cannot', async () => {
    await assertSucceeds(getDocs(collection(as('h-budget'), `${EV}/tasks`)));
    await assertFails(getDocs(collection(as('h-scan'), `${EV}/tasks`)));
  });
});

describe.skipIf(skip)('upload-only helper photos', () => {
  it('uploads and lists only their own photos', async () => {
    const db = as('h-upload');
    await assertSucceeds(addDoc(collection(db, `${EV}/photos`), { url: 'https://x', uploaderId: 'h-upload', uploaderName: 'h', createdAt: 2, uploadAuthUid: 'h-upload' }));
    await assertSucceeds(getDocs(query(collection(db, `${EV}/photos`), where('uploadAuthUid', '==', 'h-upload'))));
    await assertFails(getDocs(collection(db, `${EV}/photos`)));
    await assertFails(getDoc(doc(db, `${EV}/photos/guest`)));
    await assertFails(addDoc(collection(db, `${EV}/photos`), { url: 'https://x', uploaderId: 'h-upload', uploaderName: 'h', createdAt: 2, uploadAuthUid: 'someone-else' }));
  });

  it('a helper without the upload permission cannot add photos', async () => {
    await assertFails(addDoc(collection(as('h-scan'), `${EV}/photos`), { url: 'https://x', uploaderId: 'h-scan', uploaderName: 'h', createdAt: 2, uploadAuthUid: 'h-scan' }));
  });
});

describe.skipIf(skip)('vendor dashboard paths', () => {
  it('reads assigned work and updates status, nothing else', async () => {
    const db = as(VENDOR);
    await assertSucceeds(getDocs(query(collectionGroup(db, 'tasks'), where('assignedVendorUid', '==', VENDOR))));
    await assertSucceeds(getDocs(query(collectionGroup(db, 'rundown'), where('assignedVendorUid', '==', VENDOR))));
    await assertSucceeds(setDoc(doc(db, `${EV}/tasks/t-vendor`), {
      status: 'in_progress', statusUpdatedAt: 1, statusNote: null,
      statusUpdatedByUid: VENDOR, statusUpdatedByRole: 'vendor', isCompleted: false,
    }, { merge: true }));
    await assertFails(updateDoc(doc(db, `${EV}/tasks/t-vendor`), { estimatedCost: 1 }));
    await assertFails(updateDoc(doc(db, `${EV}/rundown/r1`), { startTime: '11:00' }));
    await assertFails(getDoc(doc(db, EV)));
    await assertFails(getDocs(collection(db, `${EV}/guests`)));
    await assertFails(getDocs(collection(db, `${APP}/users/${OWNER}/helpers`)));
  });
});
