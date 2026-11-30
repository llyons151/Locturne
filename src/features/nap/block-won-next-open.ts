import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { NAP_RUN_KEY, sharedGet, sharedRemove, sharedSet, type ActiveNap } from '../../lib/screen-time.ts';

/*
 * Dev and preview: Developer → Block victory → "Play on next open" (user 2026-11-30). Arms a flag in
 * the App Group; the next time the app opens (cold, or back from the background) it leaves a
 * finished 2h 10m block behind, as if one just ran out, and goes to Home, which plays the real
 * victory over itself the normal way (`openBlockWon`).
 */

const NEXT_OPEN_KEY = 'locturne.dev.blockWonNextOpen';
const labs = __DEV__ || process.env.EXPO_PUBLIC_DEV_LABS === '1';

export const blockWonNextOpenArmed = () => labs && !!sharedGet<boolean>(NEXT_OPEN_KEY);

export function armBlockWonNextOpen(on: boolean) {
  if (on) sharedSet(NEXT_OPEN_KEY, true);
  else sharedRemove(NEXT_OPEN_KEY);
}

/** Leaves the finished block if armed. True when it did. */
function fireNextOpen(): boolean {
  if (!blockWonNextOpenArmed()) return false;
  sharedRemove(NEXT_OPEN_KEY);
  const end = Date.now() - 1000;
  sharedSet(NAP_RUN_KEY, { start: end - 130 * 60_000, end, list: 'block' } satisfies ActiveNap);
  return true;
}

/** Root layout: fires the armed victory at launch and on each return to the foreground. */
export function useBlockWonNextOpen() {
  useEffect(() => {
    if (!labs) return;
    // Cold launch: Home is the first screen and finds the block on its own.
    fireNextOpen();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && fireNextOpen()) router.navigate('/');
    });
    return () => sub.remove();
  }, []);
}
