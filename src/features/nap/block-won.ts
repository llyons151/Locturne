import { router } from 'expo-router';

import { clockLabel } from '../../lib/i18n/format.ts';
import { accessOffSince, NAP_RUN_KEY, sharedGet, sharedRemove, selectionSize, type ActiveNap } from '../../lib/screen-time.ts';

/*
 * The Block now victory (user 2026-11-30, Block glow lab take 3: black, a blue glow climbing the
 * screen's edges, the length over the apps waking; before it, V4 "Story card"): when a block runs its
 * whole length, the next time Home is on top it fades the victory in over itself, once. At the
 * moment the block ends if Home is open (the sleeping Home hands straight over), else on the
 * next open. A block ended early (a pass, an emergency) has no victory (`endNap` forgets it).
 */

/**
 * Dev and preview: the victory's knobs (Developer → Block victory). Read each time it plays.
 * `speed` scales every timing; `sounds` the haptics.
 */
export const blockWonTuning = { speed: 1, sounds: true };
export const BLOCK_WON_DEFAULTS = { ...blockWonTuning };

/**
 * How long the victory's black takes to cover Home completely on its way in, at speed 1
 * (BlockWonModule.swift `Step.cover`, and the React fallback in block-won-screen.tsx).
 */
export const BLOCK_WON_IN_MS = 600;
export const blockWonInMs = () => BLOCK_WON_IN_MS / blockWonTuning.speed;

/** What the victory shows. Times in ms. */
export type BlockWin = { start: number; end: number; list: ActiveNap['list']; picks: number };

/** The finished block whose victory hasn't shown, or null. */
export function dueBlockWin(now = Date.now()): BlockWin | null {
  const run = sharedGet<ActiveNap>(NAP_RUN_KEY);
  if (!run || typeof run.end !== 'number' || now < run.end) return null;
  // Screen Time access seen off since it started: the apps were open for some of it, so no victory
  // (bug sweep 2026-11-30 #5). Turning access off lifts the shields without `endNap` forgetting it.
  if (accessOffSince(run.start)) {
    sharedRemove(NAP_RUN_KEY);
    return null;
  }
  return { ...run, picks: run.list === 'block' ? selectionSize('block') : 0 };
}

/** When the block whose victory is still to show ends (ms), shown yet or not; null when there's none. */
export function blockRunEnd(): number | null {
  const run = sharedGet<ActiveNap>(NAP_RUN_KEY);
  return run && typeof run.end === 'number' ? run.end : null;
}

/** The victory is on screen: it never opens again for this block. */
export function markBlockWinShown() {
  sharedRemove(NAP_RUN_KEY);
}

/** Opened this launch, before it's on screen: Home refocusing doesn't push a second. */
let opening = 0;

/** Opens the victory for the finished block, once. False when there's none due. */
export function openBlockWon(now = Date.now()): boolean {
  const win = dueBlockWin(now);
  if (!win || opening === win.start) return false;
  opening = win.start;
  router.push('/block-won');
  return true;
}

/* Dev: the demo (/block-won?demo=1) runs a made-up block that ends a few seconds in, on Home. */

let demo: BlockWin | null = null;
const demoListeners = new Set<() => void>();

/** A made-up block of `minutes`, ending `endsInMs` from now, over `list` (`picks` of them for picked apps). */
export function startDemoBlock(minutes: number, endsInMs: number, list: ActiveNap['list'] = 'block', picks = 3) {
  const end = Date.now() + endsInMs;
  demo = { start: end - minutes * 60_000, end, list, picks: list === 'block' ? picks : 0 };
  demoListeners.forEach((l) => l());
}

export const demoBlock = () => demo;

export function onDemoBlock(l: () => void) {
  demoListeners.add(l);
  return () => demoListeners.delete(l);
}

/** "2h 10m", "45m", "3h". */
export function blockLength(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** The line under the length: what slept, all of it true (no counts the shield can't give us). */
export function blockLine(win: Pick<BlockWin, 'list' | 'picks'>): string {
  if (win.list === 'night') return 'Bedtime apps asleep the whole time.';
  if (win.picks === 1) return 'Your pick slept the whole time.';
  if (win.picks > 1) return `All ${win.picks} picks slept the whole time.`;
  return 'Your apps slept the whole time.';
}

/** "3:40 pm → 5:50 pm": the block's clock times, under the apps. */
export function blockTimes(win: Pick<BlockWin, 'start' | 'end'>): string {
  const clock = (ms: number) => {
    const d = new Date(ms);
    return clockLabel(d.getHours() * 60 + d.getMinutes());
  };
  return `${clock(win.start)} → ${clock(win.end)}`;
}

/** "Fri, 2:10 PM". */
export function blockStamp(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}
