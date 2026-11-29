/**
 * The alarm's sounds (tools/sounds/alarms.py makes them), loud on purpose (user 2026-11-29). Each is a 28-second ring in the app
 * bundle (`file`, what AlarmKit and the older-iPhone notification play) and a 6-second preview
 * (`alarm_<id>.m4a`, played when it's picked in the Routine). Pure, so the plan's tests can use it.
 */
export const ALARM_SOUNDS = [
  { id: 'firebell', label: 'Fire bell', file: 'locturne-alarm-firebell.caf' },
  { id: 'siren', label: 'Air raid', file: 'locturne-alarm-siren.caf' },
  { id: 'caralarm', label: 'Car alarm', file: 'locturne-alarm-caralarm.caf' },
  { id: 'loc', label: 'Loc, furious', file: 'locturne-alarm-loc.caf' },
  { id: 'panic', label: 'Panic beeper', file: 'locturne-alarm-panic.caf' },
  // The absurd ones (docs/reports/Viral absurd alarm sounds.md): made to be filmed.
  { id: 'dracula', label: 'Dracula rising', file: 'locturne-alarm-dracula.caf' },
  { id: 'wakey', label: 'Wakey wakey', file: 'locturne-alarm-wakey.caf' },
  { id: 'diva', label: 'Opera diva', file: 'locturne-alarm-diva.caf' },
  { id: 'barnyard', label: 'Barnyard', file: 'locturne-alarm-barnyard.caf' },
] as const;

export type AlarmSoundId = (typeof ALARM_SOUNDS)[number]['id'];

export const DEFAULT_ALARM_SOUND: AlarmSoundId = 'firebell';

/** The sound's entry; an unknown id (an older save, a sound since removed) gets the default. */
export function alarmSound(id: string | undefined) {
  return ALARM_SOUNDS.find((s) => s.id === id) ?? ALARM_SOUNDS[0];
}
