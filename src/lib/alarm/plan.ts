/**
 * The alarm's plan (docs/reports/Alarm and wake methods.md, user 2026-11-28): which rings should be
 * set, worked out from the routine with no phone around it, so it can be tested. Pure.
 *
 * - **One wake-up, two finish lines.** The alarm has no mission of its own. It rings at the morning
 *   start; the ring is over once you're out of bed (the first `OUT_OF_BED_STEPS` steps since it
 *   rang, or the wake-up started); the apps wake on the wake-up itself, as always.
 * - **Each ring is a fixed date**, for the mornings in the next `HORIZON_DAYS`, re-planned on every
 *   lock change and app open (alarm/controller.ts). Fixed, not a weekly repeat, so a morning
 *   already won (woke early), freed (a pass), or not held (a night off, a lapsed plan) never rings.
 * - **"Ring again until I'm up"** (off by default) adds `BACKUP_GAPS_MIN` backups after the next
 *   morning's ring only, until that morning is out of bed. Two, never an endless chain.
 */
import { nightInto, dateKey } from '../lock-state.ts';
import type { Routine } from '../routine.ts';
import { alarmSound, DEFAULT_ALARM_SOUND, type AlarmSoundId } from './sounds.ts';

export type AlarmPrefs = {
  /** The alarm, rung at the morning start. Off until switched on in the Routine. */
  on: boolean;
  /** Two backup rings until the app sees you're up. */
  again: boolean;
  /** What it rings with (sounds.ts). */
  sound: AlarmSoundId;
};

export const DEFAULT_ALARM_PREFS: AlarmPrefs = { on: false, again: false, sound: DEFAULT_ALARM_SOUND };

/** Out of bed: steps since the ring. Step away's own number (wake/downtime.ts `DOWNTIME_STEPS`). */
export const OUT_OF_BED_STEPS = 30;
/** Backups after the ring, in minutes. */
export const BACKUP_GAPS_MIN = [5, 10] as const;
/** How far ahead the rings are set. Anyone using Locturne opens it most mornings, which re-plans. */
export const HORIZON_DAYS = 14;
/** How long after its time a ring may still be sounding, so a re-plan leaves it alone. */
export const SOUNDING_HOLD_MS = 60 * 60_000;

export type RingKind = 'main' | 'backup';

export type PlannedRing = {
  kind: RingKind;
  /** Ms since 1970. */
  at: number;
  /** The morning it wakes you for (`LockState.morningKey`). */
  morningKey: string;
  /** The sound file in the app bundle. A ring set with another sound is replaced, not kept. */
  sound: string;
};

/** A ring that's set, as remembered between launches: the plan plus the id the alarm system gave it. */
export type SetRing = PlannedRing & { id: string };

export type PlanInput = {
  now: Date;
  prefs: AlarmPrefs;
  routine: Pick<Routine, 'bedtime' | 'morningStart' | 'activeNights'>;
  /**
   * An edit waiting for bedtime (routine.ts `getPendingRoutine`): every morning after `from` rings by
   * its times and nights, as the lock will hold them (bug sweep 2026-11-30 #1: rang at the old 7:00).
   */
  pending?: { routine: PlanInput['routine']; from: number } | null;
  /**
   * Mornings with nothing to wake for: won already (woke early), freed (a pass, an emergency exit,
   * an empty or unarmed night), or past the last paid one. The controller reads these off the lock.
   */
  done: (morningKey: string) => boolean;
  /** Mornings the app has seen you out of bed on (30 steps, the wake-up started): no backups. */
  outOfBed: (morningKey: string) => boolean;
  /** Nothing sleeps (stood down after a lapse): no rings at all. */
  standingDown: boolean;
};

/** The morning starts in the next `days` days, from today's, each with whether its night is on. */
export function mornings(
  now: Date,
  inForce: PlanInput['routine'],
  days = HORIZON_DAYS,
  pending: PlanInput['pending'] = null,
): { key: string; at: Date; on: boolean }[] {
  const out: { key: string; at: Date; on: boolean }[] = [];
  for (let i = 0; i <= days; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = dateKey(day);
    // A morning ending after the waiting edit takes over is the edit's.
    const edited = pending ? nightInto(key, pending.routine) : null;
    const routine = pending && edited && edited.end.getTime() > pending.from ? pending.routine : inForce;
    const night = edited && routine === pending?.routine ? edited : nightInto(key, routine);
    // The evening before the morning, as the lock reads it (lock-state.ts `computeLock`): not the bedtime's
    // own date, which is the morning's for a bedtime after midnight (audit 2026-11-30: rang on the wrong days).
    const evening = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1).getDay();
    out.push({ key, at: night.end, on: routine.activeNights.includes(evening) });
  }
  return out;
}

/** Every ring that should be set now, soonest first. */
export function planRings(input: PlanInput): PlannedRing[] {
  const { now, prefs, routine } = input;
  if (!prefs.on || input.standingDown) return [];
  const t = now.getTime();
  const sound = alarmSound(prefs.sound).file;
  const rings: PlannedRing[] = [];
  let backupsFor: string | null = null;
  for (const morning of mornings(now, routine, HORIZON_DAYS, input.pending)) {
    if (!morning.on || input.done(morning.key)) continue;
    const at = morning.at.getTime();
    // Backups belong to the first morning still to come or under way, not to every one ahead.
    const lastBackup = at + BACKUP_GAPS_MIN[BACKUP_GAPS_MIN.length - 1] * 60_000;
    if (backupsFor === null && lastBackup > t) backupsFor = morning.key;
    // A ring that went off in the last `SOUNDING_HOLD_MS` stays planned until you're up: it may still be
    // sounding, and a re-plan on opening the app would cancel, so stop, it (bug sweep 2026-11-30 #3).
    // `reconcile` never sets one in the past again.
    const up = input.outOfBed(morning.key);
    const wanted = (ringAt: number) => ringAt > t || (!up && ringAt > t - SOUNDING_HOLD_MS);
    if (wanted(at)) rings.push({ kind: 'main', at, morningKey: morning.key, sound });
    if (prefs.again && backupsFor === morning.key && !up) {
      for (const gap of BACKUP_GAPS_MIN) {
        const b = at + gap * 60_000;
        if (wanted(b)) rings.push({ kind: 'backup', at: b, morningKey: morning.key, sound });
      }
    }
  }
  return rings.sort((a, b) => a.at - b.at);
}

/**
 * What to change: rings set that aren't in the plan go, rings planned that aren't set come. A planned
 * ring at or before `now` is only kept (it may be sounding), never set again: it would never ring.
 */
export function reconcile(set: SetRing[], planned: PlannedRing[], now = -Infinity): { cancel: string[]; add: PlannedRing[]; keep: SetRing[] } {
  const same = (a: PlannedRing, b: PlannedRing) => a.kind === b.kind && a.at === b.at && a.morningKey === b.morningKey && a.sound === b.sound;
  const keep = set.filter((s) => planned.some((p) => same(s, p)));
  const cancel = set.filter((s) => !keep.includes(s)).map((s) => s.id);
  const add = planned.filter((p) => p.at > now && !set.some((s) => same(s, p)));
  return { cancel, add, keep };
}

/** The ring that's sounding or just sounded for `morningKey`: the main ring's time, for counting steps since. */
export function ringTime(routine: PlanInput['routine'], morningKey: string): Date {
  return nightInto(morningKey, routine).end;
}

/**
 * A night rehearsal's one ring (You → Rehearse a night, user 2026-11-30: "it didn't ring"): at its
 * morning start, only with the alarm on, and no backups. Pure, like the rest of this file.
 * `rehearsal` is the one running (null once won or ended); `set` is the ring already set for one.
 */
export function rehearsalRingPlan(input: {
  now: number;
  alarmOn: boolean;
  rehearsal: { end: number; wonAt?: number; endedAt?: number } | null;
  set: { at: number } | null;
}): { cancel: boolean; scheduleAt: number | null } {
  const { now, alarmOn, rehearsal, set } = input;
  const live = rehearsal !== null && rehearsal.wonAt === undefined && rehearsal.endedAt === undefined;
  const wantAt = alarmOn && live ? rehearsal.end : null;
  // A ring already set for this morning stays, even once it's ringing (its time has passed).
  if (set && set.at === wantAt) return { cancel: false, scheduleAt: null };
  // A new one only for a morning still ahead: a ring in the past would never sound.
  return { cancel: set !== null, scheduleAt: wantAt !== null && wantAt > now ? wantAt : null };
}

/**
 * The ring's wall-clock time when it's the very next time the clock shows it (within a day), else null.
 * Those rings are set by the clock on the wall (AlarmKit's relative schedule), so a flight that changes
 * the time zone overnight still rings at 7:00 local, as the lock's morning does (audit 2026-11-30 #6).
 * Later ones stay fixed dates and are re-planned whenever the app opens.
 */
export function wallClockFor(at: number, now: number): { hour: number; minute: number } | null {
  const ring = new Date(at);
  const next = new Date(now);
  next.setHours(ring.getHours(), ring.getMinutes(), 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime() === at ? { hour: ring.getHours(), minute: ring.getMinutes() } : null;
}
