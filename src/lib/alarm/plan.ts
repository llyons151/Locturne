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
export function mornings(now: Date, routine: PlanInput['routine'], days = HORIZON_DAYS): { key: string; at: Date; on: boolean }[] {
  const out: { key: string; at: Date; on: boolean }[] = [];
  for (let i = 0; i <= days; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const key = dateKey(day);
    const night = nightInto(key, routine);
    out.push({ key, at: night.end, on: routine.activeNights.includes(night.start.getDay()) });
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
  for (const morning of mornings(now, routine)) {
    if (!morning.on || input.done(morning.key)) continue;
    const at = morning.at.getTime();
    // Backups belong to the first morning still to come or under way, not to every one ahead.
    const lastBackup = at + BACKUP_GAPS_MIN[BACKUP_GAPS_MIN.length - 1] * 60_000;
    if (backupsFor === null && lastBackup > t) backupsFor = morning.key;
    if (at > t) rings.push({ kind: 'main', at, morningKey: morning.key, sound });
    if (prefs.again && backupsFor === morning.key && !input.outOfBed(morning.key)) {
      for (const gap of BACKUP_GAPS_MIN) {
        const b = at + gap * 60_000;
        if (b > t) rings.push({ kind: 'backup', at: b, morningKey: morning.key, sound });
      }
    }
  }
  return rings.sort((a, b) => a.at - b.at);
}

/** What to change: rings set that aren't in the plan go, rings planned that aren't set come. */
export function reconcile(set: SetRing[], planned: PlannedRing[]): { cancel: string[]; add: PlannedRing[]; keep: SetRing[] } {
  const same = (a: PlannedRing, b: PlannedRing) => a.kind === b.kind && a.at === b.at && a.morningKey === b.morningKey && a.sound === b.sound;
  const keep = set.filter((s) => planned.some((p) => same(s, p)));
  const cancel = set.filter((s) => !keep.includes(s)).map((s) => s.id);
  const add = planned.filter((p) => !set.some((s) => same(s, p)));
  return { cancel, add, keep };
}

/** The ring that's sounding or just sounded for `morningKey`: the main ring's time, for counting steps since. */
export function ringTime(routine: PlanInput['routine'], morningKey: string): Date {
  return nightInto(morningKey, routine).end;
}
