import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { nightInto } from '@/lib/lock-state';
import { devPutBackProofs, devWinMorning, type MorningProof } from '@/lib/morning-proof';
import { getRoutine, isWakeMethod, type WakeMethod } from '@/lib/routine';
import { nextBedtime, syncLock } from '@/lib/lock-controller';
import { syncRehearsalRing } from '@/lib/alarm/controller';
import { armRehearsalTimerEnd, endTestLock, finishRehearsal, getRehearsal, getTestLock, rehearsalHeld, sharedGet, sharedSet, winRehearsal } from '@/lib/screen-time';

import { getPushupsPreview, setPushupsPreview } from './pushups-preview';

/**
 * The wake preview's settings (/wake-preview, You → Developer): a pretend morning at any hour,
 * and a fake stand-in for each wake-up method's sensor or native view, so the REAL morning
 * screens can be opened and laid out in a browser (`npx expo start`, press w) or a dev build
 * without walking, dancing, a printed code or a trip to the gym. Push-ups' own fakes live in
 * pushups-preview.ts. Kept in memory; a reload starts from the defaults.
 *
 * Every fake is named "Fake …" in the controls, so it's always clear what's real.
 * docs/WAKE_PREVIEW.md has the map.
 */
export type WakePreview = {
  /**
   * `real`: the lock as it is. `morning`: every screen that reads the lock (`useLock`) sees a
   * morning still to prove, so Home offers its button and every morning screen runs; a pass
   * records nothing and moves no shields, and turns this to `woke`. `woke`: that morning done.
   * `night`: a rehearsal's night (You → Rehearse a night) on Home, asleep until `since`.
   */
  phase: 'real' | 'night' | 'morning' | 'woke';
  /** The wake-up Home's pretend morning shows: the routine's, or this one whatever the routine says. */
  method: 'routine' | WakeMethod;
  /** The pedometer (expo-sensors) behind Walk steps. */
  steps: 'real' | 'walking' | 'halfway' | 'done' | 'still' | 'denied' | 'unavailable';
  /** The barcode camera (expo-camera CameraView) behind Scan a code. */
  scan: 'real' | 'fake' | 'ask' | 'denied';
  /** The location read (expo-location) behind Get to a place. */
  place: 'real' | 'walking' | 'there' | 'notThere' | 'unsure' | 'slow' | 'denied' | 'imprecise' | 'off' | 'failed';
  /** In a pretend morning with no code or place set up, use a made-up one instead of "There is no code". */
  standIns: boolean;
  /** The pretend morning just won, and with what: Home opens the payoff for it, made up. */
  won: { method: WakeMethod; at: number } | null;
  /**
   * When the pretend morning began (or, at `night`, begins), in ms: a real pedometer counts from here, not from the real
   * morning start, or a test in the afternoon is already 200 steps in (user 2026-10-28).
   */
  since: number;
};

// A browser has none of the sensors, so the fakes start on there; a phone starts real.
const web = Platform.OS === 'web';
const START: WakePreview = {
  phase: 'real',
  method: 'routine',
  steps: web ? 'walking' : 'real',
  scan: web ? 'fake' : 'real',
  place: web ? 'walking' : 'real',
  standIns: true,
  won: null,
  since: 0,
};

let current = START;
const listeners = new Set<() => void>();

export const getWakePreview = () => current;

export function setWakePreview(change: Partial<WakePreview>) {
  const starts = change.phase === 'morning' && current.phase !== 'morning';
  // A rehearsal's morning counts from its own start (`rehearseTheMorning`).
  current = { ...current, ...change, ...(starts && change.since === undefined && { since: Date.now() }) };
  listeners.forEach((l) => l());
}

export const resetWakePreview = () => setWakePreview(START);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useWakePreview = () => useSyncExternalStore(subscribe, getWakePreview, getWakePreview);

/** The phase a pretend morning shows, or null when it's the real one. */
export function pretendPhase(): 'night' | 'morning' | 'day' | null {
  const { phase } = current;
  return phase === 'real' ? null : phase === 'night' || phase === 'morning' ? phase : 'day';
}

/** When a rehearsal night on Home ends, or null outside one. */
export const pretendNightEnd = (): Date | null => (current.phase === 'night' ? new Date(current.since) : null);

/**
 * Drops the test morning without doing the wake-up, and a test lock with it (user 2026-10-28:
 * some of it is just checking the screens). The tab bar's Exit test (app-tabs.tsx).
 */
export function exitTestMorning() {
  dropCountedTest();
  if (getTestLock()) endTestLock();
  if (getRehearsal()) endRehearsal();
  setWakePreview({ phase: 'real', won: null });
}

/** When the pretend morning under way began (`since`), or null outside one. */
export const pretendSince = (): Date | null => (current.phase === 'morning' ? new Date(current.since) : null);

/** The method a pretend morning puts on Home, or null to use the routine's. */
export const pretendMethod = (): WakeMethod | null =>
  current.phase !== 'real' && current.method !== 'routine' ? current.method : null;

/**
 * A pretend morning won: nothing is recorded, the preview just moves on to "done". With the
 * method that won it, Home then opens the payoff (/morning-won) with made-up facts.
 */
/**
 * A pretend Step away timer, kept by its morning's `since` rather than in Home's state, so a
 * remount (the payoff closing, a tab switch) or a rehearsal re-opening its morning can't start a
 * fresh one-minute timer each time (user 2026-11-05: "it just resets and keeps saying 1 minute").
 * Saved in the App Group, not memory: a rehearsal has Locturne swiped away, and each relaunch
 * found the steps done and no timer, so it started another minute from then (user 2026-11-06).
 */
type PretendTimer = { since: number; reachedAt: number; endsAt: number };
const PRETEND_TIMER_KEY = 'locturne.pretendTimer';
export function getPretendTimer(since: number): PretendTimer | null {
  const saved = sharedGet<PretendTimer>(PRETEND_TIMER_KEY);
  return saved?.since === since ? saved : null;
}
export function startPretendTimer(since: number, now: number, minutes: number): PretendTimer {
  const running = getPretendTimer(since);
  if (running) return running;
  const timer = { since, reachedAt: now, endsAt: now + minutes * 60_000 };
  sharedSet(PRETEND_TIMER_KEY, timer);
  // A rehearsal's timer wakes its copy at the end with Locturne closed, as the real one does.
  const rehearsal = getRehearsal();
  if (rehearsalHeld(rehearsal) && rehearsal?.end === since) armRehearsalTimerEnd(timer.endsAt).catch(() => {});
  return timer;
}

/** The `since` of the pretend morning last won: the same morning is never re-opened (`rehearseTheMorning`). */
let wonSince: number | null = null;

export const pretendWoke = (method?: WakeMethod) => {
  if (current.phase === 'morning') wonSince = current.since;
  // You → Test the lock: the bedtime apps really sleep until the test morning on Home is won.
  if (method && getTestLock()) endTestLock();
  // A counted test: recorded as the morning's real wake-up, so the real payoff, moon and streak play.
  const counted = method ? getCountedTest() : null;
  if (method && counted) {
    sharedSet(COUNTED_KEY, null);
    devWinMorning(counted.key, method, countedWinAt(counted.key));
    syncLock();
    setWakePreview({ phase: 'real', won: null });
    return;
  }
  // You → Rehearse a night: won in Locturne rather than from the shield.
  if (method && rehearsalHeld(getRehearsal())) {
    winRehearsal();
    syncLock();
  }
  setWakePreview({ phase: 'woke', won: method ? { method, at: Date.now() } : null });
};

/**
 * A counted test wake-up (You → Developer → Morning unlocks, user 2026-11-25: wake-up posts that
 * line up): the mornings and streak before it were made up (`devSeedRunHistory`) and its win is
 * recorded as the morning `key`'s real wake-up. `held`: that morning's real proofs, taken out
 * for it and put back if it's left unwon. Saved in the App Group, so a relaunch mid-test keeps it.
 */
type CountedTest = { key: string; held: MorningProof[] };
const COUNTED_KEY = 'locturne.countedTest';

export const getCountedTest = () => sharedGet<CountedTest>(COUNTED_KEY);

export function startCountedTest(key: string, held: MorningProof[]) {
  sharedSet(COUNTED_KEY, { key, held });
}

/** A counted test left unwon: the morning's real proofs come back. */
export function dropCountedTest() {
  const counted = getCountedTest();
  if (!counted) return;
  sharedSet(COUNTED_KEY, null);
  devPutBackProofs(counted.held);
  syncLock();
}

/**
 * When a counted test's win says you got up: a few minutes after the routine's morning start
 * (posts filmed at any hour read as a morning, as the pretend payoff's 7-something), or now if
 * that's still to come.
 */
function countedWinAt(key: string, now = Date.now()): number {
  const start = nightInto(key, getRoutine(new Date(now))).end.getTime();
  const at = start + (2 + (new Date(now).getMinutes() % 12)) * 60_000;
  return at <= now ? at : now;
}

/** Ends a rehearsal unwon (You, or Exit test on its morning), then puts the day's shield words back. */
export function endRehearsal() {
  finishRehearsal();
  syncLock();
  syncRehearsalRing().catch(() => {});
  if (current.phase === 'night' || current.phase === 'morning') setWakePreview({ phase: 'real', won: null });
}

/**
 * A rehearsal night's morning on Home (features/dev/rehearsal): a test morning for its method
 * whose steps count from its morning start, as the shield's do. Winning it wakes the copy
 * (`pretendWoke`).
 */
export function rehearseTheMorning(method: WakeMethod, since: number) {
  // Already won on Home: not opened again (the 15 s resume could beat the rehearsal's finish).
  if (wonSince === since) return;
  setWakePreview({ phase: 'morning', method, since, won: null });
}

/**
 * A rehearsal's night on Home (user 2026-11-02: the test should look like a real night, so both
 * the shield's I'm up and Home can be tried): asleep until its morning start, `end`.
 */
export function rehearseTheNight(method: WakeMethod, end: number) {
  setWakePreview({ phase: 'night', method, since: end, won: null });
}

/**
 * A test lock (You → Developer → Morning unlocks) on every open and every 15 s, as
 * `resumeRehearsal`. The preview lives in memory, so after a relaunch Home showed an ordinary day
 * while the copy of the bedtime apps stayed asleep (user 2026-11-07): its test morning comes back
 * on Home. A test lock still on at the first bedtime after it started is ended, so a forgotten one
 * can't run into a real night; the monitor extension ends it at a night window's start too.
 */
export function resumeTestLock(now = new Date()) {
  const lock = getTestLock();
  if (!lock) return;
  if (nextBedtime(new Date(lock.since)).getTime() <= now.getTime()) {
    endTestLock();
    dropCountedTest();
    if (current.phase === 'morning') setWakePreview({ phase: 'real', won: null });
    return;
  }
  if (current.phase === 'real') setWakePreview({ phase: 'morning', method: isWakeMethod(lock.method) ? lock.method : 'steps', since: lock.since, won: null });
}

/** A rehearsal won from the shield: Home leaves its night or morning for the made-up payoff. */
export function rehearsalWonOnShield(method: WakeMethod, at: number) {
  if (current.phase === 'night' || current.phase === 'morning') setWakePreview({ phase: 'woke', won: { method, at } });
}

/**
 * One tap from You → Developer → UI: a pretend morning at any hour. On a phone the sensors stay
 * as they are, real unless one was faked in /wake-preview (user 2026-10-28: the demo is there to
 * check the real thing works, so a code has to really be scanned). A browser has none of them,
 * so there every "real" one switches to its fake.
 */
export function fakeTheMorning(method: WakePreview['method'] = 'routine') {
  const p = current;
  // A fresh test each tap: its steps count from now (`since`).
  if (!web) {
    setWakePreview({ phase: 'morning', method, since: Date.now() });
    return;
  }
  setWakePreview({
    phase: 'morning',
    method,
    since: Date.now(),
    steps: p.steps === 'real' ? 'walking' : p.steps,
    scan: p.scan === 'real' ? 'fake' : p.scan,
    place: p.place === 'real' ? 'walking' : p.place,
  });
  if (getPushupsPreview().scene === 'camera') setPushupsPreview({ scene: 'pushups' });
}
