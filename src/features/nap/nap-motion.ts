/**
 * The Sleep sheet changing from picking a length to the running nap (user's pick, 2026-11-28,
 * tools/nap-timer-lab/transition.html): one clock, `t`, runs 0 → 1 over `NAP_SWAP_MS`, and each
 * piece moves in its own window of it, so the change plays in order and backs out in reverse.
 *
 * In order: Loc's line and the length swap first (0–380 ms), the ruler draws into a bar
 * (0–660), the row's words fade and its highlight slides into the Add button (0–700), what's
 * asleep and "+ Add" come in (560–940), and the hold button turns into Done (260–780).
 */
export const NAP_SWAP_MS = 1000;

/** How far through its window [from, to] (ms) the piece is at clock `t`, eased, 0–1. */
export function span(t: number, from: number, to: number) {
  'worklet';
  const p = Math.min(1, Math.max(0, (t * NAP_SWAP_MS - from) / (to - from)));
  // Slow in and out, no bounce (cubic in-out, close to the app's bezier(0.65, 0, 0.35, 1)).
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}
