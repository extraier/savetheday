/**
 * One-click invitations and reminders.
 *
 *   previewGuestEmails   who would be written to, and who is left out
 *   sendGuestEmails      sends to the confirmed guests, up to 20 a call
 *   createGuestShareLink one guest's personal link, for WhatsApp
 *
 * Never twice: each guest row is claimed in a transaction before the
 * email goes out. A claim that never finished stays claimed, because an
 * email that may have arrived must not be repeated automatically.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { OwnershipError, assertOwnerOrCoOwner, readExpiresAtMillis, readRsvpDeadline } from './guestExperience.pure';
import {
  MAX_PER_CALL, isServiceFailure, mailUnits, serviceErrorCode, planMailing, skipReason,
  type MailGuest, type MailingKind, type MailStatus, type MailUnit,
} from './guestMailing.pure';
import { buildShareUrl, deliverInvitation, loadOwnerProfile, type DeliveryContext } from './invitations';
import { mergeOverride } from './invitationEmail';
import { extractSendgridApiKey } from './sendgridMailer';

const db = getFirestore();
const APP_ID = 'savetheday-production';
const REGION = 'us-central1';
const SMTP_URL = defineSecret('SMTP_URL');
const SMTP_FROM = defineSecret('SMTP_FROM');
const APP_BASE_URL = defineSecret('APP_BASE_URL');
const LINK_SECRET = defineSecret('LINK_SECRET');

type Request = { auth?: { uid: string }; data?: Record<string, unknown> };

const userRef = (ownerUid: string) => db.doc(`artifacts/${APP_ID}/users/${ownerUid}`);
const appBase = () => APP_BASE_URL.value() || 'https://savetheday.io';

/** Check the caller runs this wedding, then load its event and invitation. */
async function loadWedding(req: Request) {
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', 'sign in required');
  const ownerUid = String(req.data?.ownerUid ?? '').trim().slice(0, 128);
  const eventId = String(req.data?.eventId ?? '').trim().slice(0, 128);
  if (!ownerUid || !eventId || /\//.test(ownerUid + eventId)) {
    throw new HttpsError('invalid-argument', 'ownerUid and eventId required');
  }
  const eventRef = userRef(ownerUid).collection('events').doc(eventId);
  const [eventSnap, inviteSnap] = await Promise.all([
    eventRef.get(),
    userRef(ownerUid).collection('invitations').doc('default').get(),
  ]);
  try {
    assertOwnerOrCoOwner(eventSnap.data(), ownerUid, req.auth.uid);
  } catch (err) {
    if (err instanceof OwnershipError) throw new HttpsError(err.code, err.message);
    throw err;
  }
  return {
    ownerUid, eventId, eventRef,
    event: eventSnap.data() ?? {},
    invitation: inviteSnap.data() ?? {},
  };
}
type Wedding = Awaited<ReturnType<typeof loadWedding>>;

function readKind(value: unknown): MailingKind {
  if (value === 'invitation' || value === 'reminder') return value;
  throw new HttpsError('invalid-argument', 'unknown mailing');
}

function toMailGuest(docId: string, data: Record<string, unknown>): MailGuest {
  const reminderAtMs = readExpiresAtMillis(data.reminderAt);
  return {
    ...(data as unknown as MailGuest),
    docId,
    reminderAtMs: Number.isFinite(reminderAtMs) ? reminderAtMs : null,
  };
}

/** All guests, and the guestIds whose personal link was ever opened. */
async function loadGuests(wedding: Wedding) {
  const [guests, links] = await Promise.all([
    wedding.eventRef.collection('guests').get(),
    userRef(wedding.ownerUid).collection('guestLinks').where('eventId', '==', wedding.eventId).get(),
  ]);
  const couple = [wedding.ownerUid].concat(wedding.event.coOwners ?? []);
  const opened = new Set<string>();
  links.forEach((link) => {
    const { redeemedByUid, guestId } = link.data();
    // The couple trying a link out is not the guest opening it.
    if (redeemedByUid && !couple.includes(redeemedByUid)) opened.add(String(guestId));
  });
  return { rows: guests.docs.map((d) => toMailGuest(d.id, d.data())), opened };
}

/** The line about replying, or an error when a reminder makes no sense. */
async function rsvpNotice(wedding: Wedding, kind: MailingKind): Promise<string> {
  const snap = await wedding.eventRef.collection('guestExperience').doc('public').get();
  const rsvp = snap.data()?.rsvp;
  const deadline = readRsvpDeadline(rsvp?.deadlineAt);
  const open = rsvp?.enabled === true && deadline.state !== 'invalid'
    && (deadline.state === 'none' || deadline.ms >= Date.now());
  if (!open) {
    if (kind === 'reminder') throw new HttpsError('failed-precondition', 'RSVP is not open');
    return '';
  }
  let by = '';
  if (deadline.state === 'set') {
    const day = new Date(deadline.ms + 8 * 3600_000);
    by = `於 ${day.getUTCFullYear()}年${day.getUTCMonth() + 1}月${day.getUTCDate()}日 或之前`;
  }
  return kind === 'reminder'
    ? `我們尚未收到您的回覆，請${by}開啟電子喜帖回覆出席。`
    : `請${by}開啟電子喜帖回覆出席。`;
}

export const previewGuestEmails = onCall({ region: REGION }, async (req) => {
  const kind = readKind(req.data?.kind);
  const wedding = await loadWedding(req as Request);
  await rsvpNotice(wedding, kind);
  const { rows, opened } = await loadGuests(wedding);
  const { recipients, skipped } = planMailing(kind, rows, opened, Date.now());
  return {
    recipients: recipients.map(({ contact, members }) => ({
      guestDocId: contact.docId,
      name: String(contact.name ?? ''),
      email: String(contact.email).trim(),
      people: members.length + 1,
    })),
    skipped,
    // Invitations sent before sending was recorded per guest.
    unrecordedSends: !rows.some((g) => g.inviteStatus) && Number(wedding.invitation.sentCount) > 0,
  };
});

type SendOutcome = { guestDocId: string; status: MailStatus | 'skipped' };

export const sendGuestEmails = onCall(
  {
    region: REGION,
    timeoutSeconds: 120,
    memory: '512MiB',
    secrets: [SMTP_URL, SMTP_FROM, APP_BASE_URL, LINK_SECRET],
  },
  async (req): Promise<{ results: SendOutcome[]; serviceError?: string }> => {
    const kind = readKind(req.data?.kind);
    const wanted = req.data?.guestDocIds;
    if (!Array.isArray(wanted) || wanted.length === 0 || wanted.length > MAX_PER_CALL) {
      throw new HttpsError('invalid-argument', `1 to ${MAX_PER_CALL} guests per call`);
    }
    const wedding = await loadWedding(req as Request);
    const smtpUrl = SMTP_URL.value();
    // Checked before anything is claimed, so a missing key costs nothing.
    if (!extractSendgridApiKey(smtpUrl)) {
      throw new HttpsError('failed-precondition', 'email is not configured');
    }
    const notice = await rsvpNotice(wedding, kind);
    const [{ rows, opened }, ownerProfile] = await Promise.all([
      loadGuests(wedding),
      loadOwnerProfile(wedding.ownerUid),
    ]);
    const units = new Map(mailUnits(rows).map((unit) => [unit.contact.docId, unit]));
    const ctx: DeliveryContext = {
      appBase: appBase(),
      smtpUrl,
      from: SMTP_FROM.value(),
      ownerUid: wedding.ownerUid,
      eventId: wedding.eventId,
      event: wedding.event,
      invitation: wedding.invitation,
      ownerProfile,
    };

    const results: SendOutcome[] = [];
    let serviceError: string | undefined;
    for (const guestDocId of new Set(wanted.map(String))) {
      const unit = units.get(guestDocId);
      const claimed = unit && await claim(wedding, kind, unit, opened);
      if (!claimed) {
        results.push({ guestDocId, status: 'skipped' });
        continue;
      }
      const outcome = await deliver(ctx, kind, claimed, notice, wedding);
      results.push({ guestDocId, status: outcome.status });
      if (outcome.serviceError) {
        serviceError = outcome.serviceError;
        break;
      }
    }
    const sent = results.filter((r) => r.status === 'sent').length;
    if (kind === 'invitation' && sent > 0) {
      await userRef(wedding.ownerUid).collection('invitations').doc('default').set(
        { sentCount: FieldValue.increment(sent), lastSentAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
    }
    return serviceError ? { results, serviceError } : { results };
  },
);

const FIELDS = {
  invitation: { status: 'inviteStatus', at: 'inviteSentAt' },
  reminder: { status: 'reminderStatus', at: 'reminderAt' },
} as const;

/** Re-check the live row and mark it 'sending'. Null when it must not be sent. */
async function claim(
  wedding: Wedding, kind: MailingKind, unit: MailUnit, opened: ReadonlySet<string>,
): Promise<MailUnit | null> {
  const ref = wedding.eventRef.collection('guests').doc(unit.contact.docId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const live = toMailGuest(snap.id, snap.data() ?? {});
    const contact = { ...live, rsvpStatus: live.rsvpStatus ?? unit.contact.rsvpStatus };
    const fresh: MailUnit = { contact, members: unit.members };
    if (skipReason(kind, fresh, opened, Date.now())) return null;
    tx.update(ref, { [FIELDS[kind].status]: 'sending', [FIELDS[kind].at]: FieldValue.serverTimestamp() });
    return fresh;
  });
}

async function deliver(
  ctx: DeliveryContext, kind: MailingKind, unit: MailUnit, notice: string, wedding: Wedding,
): Promise<{ status: MailStatus; serviceError?: string }> {
  let status: MailStatus = 'failed';
  let serviceError: string | undefined;
  try {
    const result = await deliverInvitation(ctx, unit.contact, unit.members, {
      notice,
      reminder: kind === 'reminder',
    });
    if (result.ok) status = 'sent';
    else {
      if (result.uncertain) status = 'unknown';
      // Only the code goes to the couple; the provider's text stays in the log.
      else if (isServiceFailure(result)) serviceError = serviceErrorCode(result);
      console.error(`[sendGuestEmails] ${status}:`, result.error);
    }
  } catch (err) {
    // deliverInvitation only throws while preparing, before sending.
    console.error('[sendGuestEmails] could not prepare:', err);
  }
  // If this write fails the row stays 'sending', which also blocks a repeat.
  await wedding.eventRef.collection('guests').doc(unit.contact.docId)
    .update({ [FIELDS[kind].status]: status, [FIELDS[kind].at]: Timestamp.now() })
    .catch((err) => console.error('[sendGuestEmails] could not record the result:', err));
  return { status, serviceError };
}

export const createGuestShareLink = onCall(
  { region: REGION, secrets: [APP_BASE_URL, LINK_SECRET] },
  async (req) => {
    const guestDocId = String(req.data?.guestDocId ?? '').trim();
    if (!guestDocId || guestDocId.includes('/')) {
      throw new HttpsError('invalid-argument', 'guestDocId required');
    }
    const wedding = await loadWedding(req as Request);
    const guest = (await wedding.eventRef.collection('guests').doc(guestDocId).get()).data();
    if (typeof guest?.guestId !== 'string') throw new HttpsError('not-found', 'guest not found');
    const eventDate = mergeOverride(wedding.invitation.dateOverride, wedding.event.date);
    return { url: buildShareUrl(appBase(), wedding.ownerUid, wedding.eventId, guest.guestId, eventDate) };
  },
);
