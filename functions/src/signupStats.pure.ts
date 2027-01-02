/** 後台註冊數字: pure counting. Couples and vendors never overlap. */
const HOUR = 36e5;
export const PERIODS = { day: 24 * HOUR, week: 7 * 24 * HOUR, month: 30 * 24 * HOUR } as const;
export type Period = keyof typeof PERIODS;

export type Account = { uid: string; email: string | null; name: string | null; createdAt: number; anonymous: boolean };
/** A vendor doc somebody signed in to create or claim. Imported listings are not sign-ups. */
export type VendorRecord = { uid: string; name: string | null; status: string | null; joinedAt: number | null };
export type Signup = { uid: string; kind: 'couple' | 'vendor'; name: string | null; email: string | null; status: string | null; at: number };
export type Counts = Record<Period, { now: number; before: number }> & { total: number };

/** One row per account. Guests who only opened a link (anonymous) are left out. */
export function signups(accounts: Account[], vendors: VendorRecord[]): Signup[] {
  const byUid = new Map(vendors.map((v) => [v.uid, v]));
  return accounts
    .filter((a) => !a.anonymous)
    .map((a): Signup => {
      const vendor = byUid.get(a.uid);
      return {
        uid: a.uid,
        kind: vendor ? 'vendor' : 'couple',
        name: vendor?.name || a.name,
        email: a.email,
        status: vendor?.status ?? null,
        // A vendor counts from the day they applied, not the day the account was made.
        at: vendor?.joinedAt ?? a.createdAt,
      };
    })
    .sort((x, y) => y.at - x.at);
}

export function countSignups(rows: Signup[], kind: Signup['kind'], now: number): Counts {
  const times = rows.filter((r) => r.kind === kind).map((r) => r.at);
  const between = (from: number, to: number) => times.filter((t) => t > from && t <= to).length;
  const out = { total: times.length } as Counts;
  for (const [key, span] of Object.entries(PERIODS) as Array<[Period, number]>) {
    out[key] = { now: between(now - span, now), before: between(now - 2 * span, now - span) };
  }
  return out;
}
