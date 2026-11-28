import { router } from 'expo-router';

import { NAP_RUN_KEY, sharedGet, sharedRemove, selectionSize, type ActiveNap } from '../../lib/screen-time.ts';

/*
 * The Block now victory (user 2026-11-28, Block Now Lab V4 "Story card"): when a block runs its
 * whole length, the next time Home is on top it fades the victory in over itself, once. At the
 * moment the block ends if Home is open (the sleeping Home hands straight over), else on the
 * next open. A block ended early (a pass, an emergency) has no victory (`endNap` forgets it).
 */

/**
 * Dev and preview: the victory's knobs (Developer → Block victory). Read each time it plays.
 * `speed` scales every timing; `moonMs` is the rise at speed 1; `moonSize` the risen moon's
 * share of the default size; `sounds` the chime, thud and haptics.
 */
export const blockWonTuning = { speed: 1, moonMs: 1700, moonSize: 0.86, sounds: true };
export const BLOCK_WON_DEFAULTS = { ...blockWonTuning };

/** How long the victory takes to cover Home on its way in (block-won-screen.tsx), at the current speed. */
export const BLOCK_WON_IN_MS = 900;
export const blockWonInMs = () => BLOCK_WON_IN_MS / blockWonTuning.speed;

/** What the victory shows. Times in ms. */
export type BlockWin = { start: number; end: number; list: ActiveNap['list']; picks: number };

/** The finished block whose victory hasn't shown, or null. */
export function dueBlockWin(now = Date.now()): BlockWin | null {
  const run = sharedGet<ActiveNap>(NAP_RUN_KEY);
  if (!run || typeof run.end !== 'number' || now < run.end) return null;
  return { ...run, picks: run.list === 'block' ? selectionSize('block') : 0 };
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

/** "Fri, 2:10 PM". */
export function blockStamp(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}
