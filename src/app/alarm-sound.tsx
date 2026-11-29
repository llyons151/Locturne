import { SleepSheet } from '@/features/nap/sleep-sheet';
import { AlarmSoundSheet } from '@/features/routine/alarm-sound-sheet';

/** The alarm's sound, opened from the Routine tab's Alarm card, in the Sleep sheet's floating card. */
export default function AlarmSoundRoute() {
  return (
    <SleepSheet>
      <AlarmSoundSheet />
    </SleepSheet>
  );
}
