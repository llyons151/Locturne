import type { Phase } from './lock-state.ts';
import { benchGoalOf, danceGoalOf, pullupGoalOf, pushupGoalOf, type Routine, type WakeMethod } from './routine.ts';

/**
 * The widgets' timeline (targets/LocturneWidget), worked out with no app around it so it can be
 * tested: the lock from now on as stretches, read moment by moment with nothing proven ahead.
 * widget-state.ts writes it to the App Group.
 */
export type WidgetEntry = {
  /** Seconds since 1970: when this stretch starts, and when it ends (the next entry's start). */
  at: number;
  until: number;
  phase: Phase;
  /** What wakes the apps that morning, said short: "walk 200", "10 push-ups". */
  wake: string;
};

export type WidgetState = {
  v: 1;
  mornings: number;
  entries: WidgetEntry[];
};

/** How far ahead the timeline runs, and at most how many stretches. */
const AHEAD_MS = 8 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 24;

/** The wake-up, short enough for a Lock Screen line. */
export function wakeShort(
  routine: Pick<Routine, 'method' | 'stepGoal' | 'pushupGoal' | 'danceGoal' | 'pullupGoal' | 'benchGoal'>,
  method: WakeMethod = routine.method,
): string {
  switch (method) {
    case 'steps':
      return `walk ${routine.stepGoal}`;
    case 'dance':
      return `dance ${danceGoalOf(routine)}s`;
    case 'pushups':
      return `${pushupGoalOf(routine)} push-ups`;
    case 'pullups':
      return `${pullupGoalOf(routine)} pull-ups`;
    case 'bench':
      return `${benchGoalOf(routine)} bench reps`;
    case 'scan':
      return 'scan your code';
    case 'place':
      return 'get to your place';
    case 'downtime':
      return 'step away';
    case 'grass':
      return 'touch grass';
    case 'sun':
      return 'get some sun';
    case 'pet':
      return 'pet your pet';
    case 'bed':
      return 'make your bed';
  }
}

/** The lock from `now` on, one entry per stretch, as `readLock` reads each moment with nothing proven ahead. */
export function widgetTimeline(
  now: Date,
  read: (at: Date) => { phase: Phase; nextChange: Date },
  routine: (at: Date) => Routine,
  mornings: () => number,
): WidgetState {
  const entries: WidgetEntry[] = [];
  let at = now;
  const end = now.getTime() + AHEAD_MS;
  while (entries.length < MAX_ENTRIES && at.getTime() < end) {
    const state = read(at);
    const next = state.nextChange.getTime() > at.getTime() ? state.nextChange : new Date(at.getTime() + 60 * 60 * 1000);
    const last = entries.at(-1);
    const wake = wakeShort(routine(at));
    // A morning ahead reads as free (its night hasn't run, so nothing says it was held), but a night
    // that locks leads into a morning that holds until it's proven: so a day straight after a night
    // in the timeline is that morning. Only now's stretch is read as it really is.
    const phase: Phase = last?.phase === 'night' && state.phase === 'day' ? 'morning' : state.phase;
    if (last && last.phase === phase && last.wake === wake) last.until = Math.round(next.getTime() / 1000);
    else entries.push({ at: Math.round(at.getTime() / 1000), until: Math.round(next.getTime() / 1000), phase, wake });
    // A second past the change, so the next read is on its far side.
    at = new Date(next.getTime() + 1000);
  }
  return { v: 1, mornings: mornings(), entries };
}

