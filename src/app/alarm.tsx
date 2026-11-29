import { SleepSheet } from '@/features/nap/sleep-sheet';
import { AlarmSheet } from '@/features/routine/alarm-sheet';

/** The alarm, opened from its tile on the Routine tab, in the Sleep sheet's floating card. */
export default function AlarmRoute() {
  return (
    <SleepSheet>
      <AlarmSheet />
    </SleepSheet>
  );
}
