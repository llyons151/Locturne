import { useEffect, useRef } from 'react';

import { play } from '@/lib/sound';

/**
 * A soft pip each time the walk passes a quarter (25%, 50%, 75%), a step higher each time, so a
 * walk you can't see still tells you it's counting. The last quarter is the wake-up's chime. The
 * count already past when the walk opens doesn't pip: only steps walked while it's open do.
 */
export function useStepPips(counting: boolean, steps: number, goal: number) {
  const quarter = useRef<number | null>(null);
  useEffect(() => {
    if (!counting || goal <= 0) return;
    const q = Math.min(3, Math.floor((steps / goal) * 4));
    if (quarter.current !== null && q > quarter.current) play('pip', 0.7, [1, 1.12, 1.26][q - 1] ?? 1);
    quarter.current = q;
  }, [counting, steps, goal]);
}
