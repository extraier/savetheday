/**
 * Photographer shot list: pure helpers. The list lives in one doc per
 * event and is only reached through callables, so these functions are
 * the whole trust boundary for what a client may store.
 */

export const SHOT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;
export const MAX_SHOTS = 150;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
const RUNDOWN_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export type Shot = {
  id: string;
  title: string;
  note: string;
  rundownId: string;
  done: boolean;
  doneAt: number | null;
};

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/**
 * Clean a list the couple sent. Ticks are never taken from the client
 * here: an item keeps the tick it already had on the server, and a new
 * item starts unticked. So a save cannot undo the photographer's ticks.
 */
export function cleanShots(input: unknown, existing: Shot[] = []): Shot[] {
  if (!Array.isArray(input)) return [];
  const before = new Map(existing.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const out: Shot[] = [];
  for (const raw of input) {
    if (out.length >= MAX_SHOTS) break;
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = typeof r.id === 'string' && ID_PATTERN.test(r.id) ? r.id : '';
    const title = text(r.title, 80);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const old = before.get(id);
    out.push({
      id,
      title,
      note: text(r.note, 200),
      rundownId: typeof r.rundownId === 'string' && RUNDOWN_ID_PATTERN.test(r.rundownId) ? r.rundownId : '',
      done: old?.done === true,
      doneAt: old?.done === true ? old.doneAt ?? null : null,
    });
  }
  return out;
}

/** Stored shots, tolerant of anything odd in the doc. */
export function storedShots(value: unknown): Shot[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s) => s && typeof s === 'object' && typeof (s as Shot).id === 'string')
    .map((s) => {
      const r = s as Record<string, unknown>;
      return {
        id: String(r.id),
        title: text(r.title, 80),
        note: text(r.note, 200),
        rundownId: typeof r.rundownId === 'string' ? r.rundownId : '',
        done: r.done === true,
        doneAt: typeof r.doneAt === 'number' ? r.doneAt : null,
      };
    });
}

export function tickShot(shots: Shot[], id: string, done: boolean, now: number): Shot[] | null {
  if (!shots.some((s) => s.id === id)) return null;
  return shots.map((s) => (s.id === id ? { ...s, done, doneAt: done ? now : null } : s));
}

/** Only the rundown slots the list points at, with display fields only. */
export function linkedSlots(
  shots: Shot[],
  rundown: Array<Record<string, unknown> & { id: string }>,
): Array<{ id: string; title: string; startTime: string }> {
  const wanted = new Set(shots.map((s) => s.rundownId).filter(Boolean));
  return rundown
    .filter((r) => wanted.has(r.id))
    .map((r) => ({ id: r.id, title: text(r.title, 80), startTime: text(r.startTime, 5) }));
}
