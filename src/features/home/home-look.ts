import type { HomeAction } from './home-content';

/**
 * Each state's own look, so they differ by more than their words (docs/APP_RATING_2026-10-15.md):
 * - `day`: the countdown to bedtime is the big number, the button is the quiet pill.
 * - `evening`: the last hour, its countdown over a track filling to bedtime.
 * - `night`: the wake time is the big number; the top dims. The button stays the quiet pill, as by day
 *   (user 2026-11-11: plain text there read as a missing button).
 * - `morning`: the main action is the white primary button, whatever the method; walking
 *   instead is the quiet link under it.
 * - `done`: the morning just won, "Up at 7:06 am".
 * - `problem`: something to fix takes over: the top goes and the fix is the primary button.
 * - `nap`: a Block now by day (user's pick, 2026-11-28, "A · Countdown"): the time until the apps
 *   wake is the big number over a track filling toward it, the top dims as at night, and the button adds apps.
 * - `plain`: the headline and line (passes, nights off).
 */
export type HomeLook = 'day' | 'evening' | 'night' | 'morning' | 'done' | 'problem' | 'nap' | 'plain';

/** How the action is drawn: the white primary button or the quiet glass pill. */
export function actionWeight(look: HomeLook, action: HomeAction | null): 'primary' | 'pill' {
  if (look === 'problem') return 'primary';
  if (look === 'morning') return 'primary';
  return 'pill';
}

/**
 * How bright the top (mornings, screen time, the week) is: dim at night, gone for a problem.
 * `keepTop`: a problem that leaves the rest true keeps it (the wake-up's camera or motion access
 * off: the streak and screen time still stand, user 2026-11-21).
 */
export function topLevel(look: HomeLook, keepTop = false): number {
  return look === 'problem' ? (keepTop ? 1 : 0) : look === 'night' || look === 'nap' ? 0.35 : 1;
}
