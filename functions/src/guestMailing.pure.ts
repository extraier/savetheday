/**
 * Who gets an invitation or a reminder. Pure: the callables in
 * ./guestMailing.ts load the rows, and this decides. The preview and
 * the send both go through planMailing, so the number the couple
 * confirms is the number that is sent.
 */
export type MailingKind = 'invitation' | 'reminder';
/** 'unknown': the mail provider never answered, so it may have gone out. */
export type MailStatus = 'sending' | 'sent' | 'failed' | 'unknown';

export interface MailGuest {
  docId: string;
  guestId: string;
  name?: string;
  email?: string;
  source?: string;
  householdId?: string;
  isHouseholdParent?: boolean;
  rsvpStatus?: string;
  inviteStatus?: MailStatus;
  reminderStatus?: MailStatus;
  reminderAtMs?: number | null;
  linkOpenedAt?: unknown;
  whatsappOpenedAt?: unknown;
}

export interface MailUnit {
  contact: MailGuest;
  members: MailGuest[];
}

/**
 * True when the mail service refused us rather than this address: a bad
 * key, no credits, too many requests, or an outage. Every other guest
 * would fail the same way.
 */
export function isServiceFailure(result: { uncertain?: boolean; statusCode?: number }): boolean {
  if (result.uncertain) return false;
  const code = result.statusCode;
  return code === undefined || code === 401 || code === 403 || code === 429 || code >= 500;
}

/**
 * A short code for support. SendGrid answers 401 both for a bad key and
 * for used-up credits, so the second gets its own.
 */
export function serviceErrorCode(result: { statusCode?: number; error?: string }): string {
  const code = String(result.statusCode ?? 'network');
  return /credits? exceeded/i.test(result.error ?? '') ? `${code}-credits` : code;
}

export const REMINDER_GAP_MS = 3 * 24 * 60 * 60 * 1000;
export const MAX_PER_CALL = 20;

export const SKIP_REASONS = ['noEmail', 'already', 'uncertain', 'replied', 'notInvited', 'recent'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value.trim());
}

const replied = (g: MailGuest) => g.rsvpStatus === 'attending' || g.rsvpStatus === 'declined';

/**
 * One unit per email. A family is written to at the parent's address;
 * when the parent has none, members with their own address get their
 * own email. Walk-ins were never invited.
 */
export function mailUnits(guests: MailGuest[]): MailUnit[] {
  const invited = guests.filter((g) => g.source !== 'walk-in');
  const parents = new Set(invited.filter((g) => g.isHouseholdParent).map((g) => g.guestId));
  const isMember = (g: MailGuest) =>
    Boolean(g.householdId && g.householdId !== g.guestId && parents.has(g.householdId));
  return invited.filter((g) => !isMember(g)).flatMap((g) => {
    const members = g.isHouseholdParent
      ? invited.filter((m) => isMember(m) && m.householdId === g.guestId)
      : [];
    if (isEmail(g.email)) return [{ contact: g, members }];
    const reachable = members.filter((m) => isEmail(m.email));
    // A reply from the parent covers the family, so carry it along.
    if (reachable.length > 0) {
      return reachable.map((m) => ({
        contact: replied(g) ? { ...m, rsvpStatus: g.rsvpStatus } : m,
        members: [],
      }));
    }
    return [{ contact: g, members }];
  });
}

/** Why this unit must not be emailed now, or null when it may be. */
export function skipReason(
  kind: MailingKind,
  unit: MailUnit,
  opened: ReadonlySet<string>,
  nowMs: number,
): SkipReason | null {
  const { contact, members } = unit;
  if (!isEmail(contact.email)) return 'noEmail';
  const hasOpened = [contact, ...members].some((g) => g.linkOpenedAt || opened.has(g.guestId));
  const uncertain = contact.inviteStatus === 'sending' || contact.inviteStatus === 'unknown';
  if (kind === 'invitation') {
    // Opening the personal link proves the invitation arrived, also for
    // invitations sent before sending was recorded.
    if (contact.inviteStatus === 'sent' || hasOpened) return 'already';
    return uncertain ? 'uncertain' : null;
  }
  if (replied(contact) || (members.length > 0 && members.every(replied))) return 'replied';
  if (!hasOpened && !uncertain && contact.inviteStatus !== 'sent' && !contact.whatsappOpenedAt) {
    return 'notInvited';
  }
  if (
    contact.reminderStatus && contact.reminderStatus !== 'failed'
    && typeof contact.reminderAtMs === 'number'
    && nowMs - contact.reminderAtMs < REMINDER_GAP_MS
  ) return 'recent';
  return null;
}

export function planMailing(
  kind: MailingKind,
  guests: MailGuest[],
  opened: ReadonlySet<string>,
  nowMs: number,
): { recipients: MailUnit[]; skipped: Record<SkipReason, number> } {
  const skipped = Object.fromEntries(SKIP_REASONS.map((r) => [r, 0])) as Record<SkipReason, number>;
  const recipients = mailUnits(guests).filter((unit) => {
    const reason = skipReason(kind, unit, opened, nowMs);
    if (reason) skipped[reason] += 1;
    return !reason;
  });
  return { recipients, skipped };
}
