/**
 * A bulk guest import is one batch. Rules must let the couple save and
 * undo it, and nobody else. Runs with FIRESTORE_RULES_TEST=1.
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collection, deleteDoc, doc, getDocs, setDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const skip = process.env.FIRESTORE_RULES_TEST !== '1';
const base = 'artifacts/savetheday-production/users/import-owner';
const guests = `${base}/events/demo/guests`;

describe.skipIf(skip)('bulk guest import rules', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: 'savetheday-guest-import-rules',
      firestore: { rules: readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8') },
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(db, `${base}/events/demo`), { name: '示範', coOwners: ['import-partner'] });
      await setDoc(doc(db, `${base}/coOwners/import-partner`), { status: 'active' });
      await setDoc(doc(db, `${guests}/old`), { guestId: 'OLD', name: '原有嘉賓', eventId: 'demo' });
    });
  });
  afterAll(async () => { if (env) await env.cleanup(); });

  const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
  const add = (db: Firestore, n: number) => {
    const batch = writeBatch(db);
    const refs = Array.from({ length: n }, (_, i) => {
      const ref = doc(collection(db, guests));
      batch.set(ref, {
        eventId: 'demo', guestId: `G${i}`, name: `示範${i}`, phone: '91234567', email: '',
        group: '同事', headCount: 1, tableNumber: '未分配', hasAttended: false, createdAt: 1,
      });
      return ref;
    });
    return { refs, done: batch.commit() };
  };

  it.each([['import-owner', 450], ['import-partner', 100]] as const)('%s saves %i rows and undo restores the list', async (uid, n) => {
    const db = as(uid);
    const { refs, done } = add(db, n);
    await assertSucceeds(done);
    expect((await getDocs(collection(db, guests))).size).toBe(n + 1);
    const undo = writeBatch(db);
    refs.forEach((ref) => undo.delete(ref));
    await assertSucceeds(undo.commit());
    const left = await getDocs(collection(db, guests));
    expect(left.docs.map((d) => [d.id, d.data()])).toEqual([['old', { guestId: 'OLD', name: '原有嘉賓', eventId: 'demo' }]]);
  });

  it('refuses a stranger', async () => {
    await assertFails(add(as('stranger'), 2).done);
    await assertFails(deleteDoc(doc(as('stranger'), `${guests}/old`)));
  });
});
