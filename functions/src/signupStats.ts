/** admin_signupStats: how many couples and vendors signed up lately, and who. Admin only. */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { countSignups, signups, type Account, type VendorRecord } from './signupStats.pure';

const MAX_PAGES = 20; // 20,000 accounts
const RECENT = 30;

const millis = (value: unknown): number | null =>
  value && typeof (value as { toMillis?: unknown }).toMillis === 'function' ? (value as { toMillis: () => number }).toMillis() : null;

export const admin_signupStats = onCall({ cors: true, region: 'us-central1' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (req.auth.token.admin !== true) throw new HttpsError('permission-denied', 'Admin only.');

  const accounts: Account[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    for (const u of page.users) {
      accounts.push({
        uid: u.uid,
        email: u.email || null,
        name: u.displayName || null,
        createdAt: Date.parse(u.metadata.creationTime),
        anonymous: !u.email && !u.phoneNumber && u.providerData.length === 0,
      });
    }
    pageToken = page.pageToken;
    pages += 1;
  } while (pageToken && pages < MAX_PAGES);

  const docs = await getFirestore().collection('vendors').select('name', 'status', 'vendorUid', 'createdAt', 'claimedAt').get();
  const vendors: VendorRecord[] = docs.docs
    .filter((d) => d.get('vendorUid') === d.id)
    .map((d) => ({
      uid: d.id,
      name: typeof d.get('name') === 'string' ? d.get('name') : null,
      status: typeof d.get('status') === 'string' ? d.get('status') : null,
      joinedAt: millis(d.get('claimedAt')) ?? millis(d.get('createdAt')),
    }));

  const now = Date.now();
  const rows = signups(accounts, vendors);
  return {
    couples: countSignups(rows, 'couple', now),
    vendors: countSignups(rows, 'vendor', now),
    recent: rows.slice(0, RECENT),
    complete: !pageToken,
    at: now,
  };
});
