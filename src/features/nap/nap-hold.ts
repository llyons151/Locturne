import { useSyncExternalStore } from 'react';

/**
 * Home keeps its usual look while the Sleep sheet that just started a nap is still open, and
 * changes to the nap only once the sheet goes down (user 2026-11-28: "that way it doesn't all
 * change at once"). The sheet holds it from the moment the nap starts until it closes.
 */
let held = false;
const listeners = new Set<() => void>();

export function holdNapLook(on: boolean) {
  if (held === on) return;
  held = on;
  listeners.forEach((l) => l());
}

export const useNapLookHeld = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => held,
  );
