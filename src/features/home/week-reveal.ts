import type { WeekDay } from './week';

/**
 * How the payoff's week comes in, a day at a time (the payoff sequences, payoff-seq.tsx; user
 * 2026-11-28). Unset: the week is just there, as on Home.
 *
 * - flip: each day turns over side-on, like a word-game tile
 * - pop: each day grows in from small, with a little bounce
 * - drop: each day falls in from above
 * - sweep: a quick left-to-right fade, a line running along the days
 * - fade: all of them at once, softly
 */
export type WeekReveal = {
  shown: boolean;
  kind: 'flip' | 'pop' | 'drop' | 'sweep' | 'fade';
  /** From `shown` to the first day, and between days. */
  delayMs: number;
  staggerMs: number;
};

/** Today's lands last, after the rest and a beat, so the morning just won is the one you watch. */
export const TODAY_BEAT_MS = 140;

/** When day `i` of `days` lands, from `shown`; null where the week has no reveal. */
export function dayDelayMs(reveal: WeekReveal, days: WeekDay[], i: number): number {
  if (reveal.kind === 'fade') return reveal.delayMs;
  const day = days[i];
  if (day.today && reveal.kind !== 'sweep') return reveal.delayMs + (days.length - 1) * reveal.staggerMs + TODAY_BEAT_MS;
  // The days before today keep their order; the ones after close up the gap today left.
  const today = days.findIndex((d) => d.today);
  const slot = reveal.kind === 'sweep' || today < 0 || i < today ? i : i - 1;
  return reveal.delayMs + slot * reveal.staggerMs;
}
