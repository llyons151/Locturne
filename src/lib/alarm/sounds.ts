/**
 * The alarm's sounds (tools/sounds/alarms.py makes them). Each is a 28-second ring in the app
 * bundle (`file`, what AlarmKit and the older-iPhone notification play) and a 6-second preview
 * (`alarm_<id>.m4a`, played when it's picked in the Routine). Pure, so the plan's tests can use it.
 */
export const ALARM_SOUNDS = [
  { id: 'bells', label: 'Moon bells', file: 'locturne-alarm.caf' },
  { id: 'sunrise', label: 'Sunrise', file: 'locturne-alarm-sunrise.caf' },
  { id: 'birdsong', label: 'Birdsong', file: 'locturne-alarm-birdsong.caf' },
  { id: 'loc', label: 'Loc', file: 'locturne-alarm-loc.caf' },
  { id: 'beeper', label: 'Beeper', file: 'locturne-alarm-beeper.caf' },
] as const;

export type AlarmSoundId = (typeof ALARM_SOUNDS)[number]['id'];

export const DEFAULT_ALARM_SOUND: AlarmSoundId = 'bells';

/** The sound's entry; an unknown id (an older save, a sound since removed) gets the default. */
export function alarmSound(id: string | undefined) {
  return ALARM_SOUNDS.find((s) => s.id === id) ?? ALARM_SOUNDS[0];
}
