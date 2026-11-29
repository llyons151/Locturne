import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import type { AlarmSoundId } from './sounds';

/**
 * Hearing an alarm sound while picking it (Routine → Alarm → Sound), like the Clock app's list:
 * a tap plays that sound's 6-second preview, a second sound cuts off the first, and closing the
 * list stops it. Unlike the app's UI sounds (lib/sound.ts) it plays with the ring switch on silent,
 * as a sound you asked to hear, then hands the audio session back to them.
 */
const FILES: Record<AlarmSoundId, number> = {
  firebell: require('../../../assets/sounds/alarm_firebell.m4a'),
  siren: require('../../../assets/sounds/alarm_siren.m4a'),
  caralarm: require('../../../assets/sounds/alarm_caralarm.m4a'),
  loc: require('../../../assets/sounds/alarm_loc.m4a'),
  panic: require('../../../assets/sounds/alarm_panic.m4a'),
  dracula: require('../../../assets/sounds/alarm_dracula.m4a'),
  wakey: require('../../../assets/sounds/alarm_wakey.m4a'),
  diva: require('../../../assets/sounds/alarm_diva.m4a'),
  barnyard: require('../../../assets/sounds/alarm_barnyard.m4a'),
};

/** All at full: the point is loud (user 2026-11-29). */
const VOLUME: Record<AlarmSoundId, number> = { firebell: 1, siren: 1, caralarm: 1, loc: 1, panic: 1, dracula: 1, wakey: 1, diva: 1, barnyard: 1 };

let current: AudioPlayer | null = null;

let stopTimer: ReturnType<typeof setTimeout> | null = null;

/** Plays the sound's preview; with `forMs`, cut off after that long (onboarding: a taste, 1.5 s). */
export function previewAlarmSound(id: AlarmSoundId, forMs?: number) {
  stopAlarmPreview();
  if (forMs) stopTimer = setTimeout(stopAlarmPreview, forMs);
  try {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
    const p = createAudioPlayer(FILES[id]);
    p.volume = VOLUME[id];
    p.play();
    current = p;
  } catch {
    // No audio (a test, the web preview without a tap yet): the pick still counts.
  }
}

export function stopAlarmPreview() {
  if (stopTimer) clearTimeout(stopTimer);
  stopTimer = null;
  const p = current;
  current = null;
  if (!p) return;
  try {
    p.pause();
    p.remove();
  } catch {
    // Already gone.
  }
  // Back to lib/sound.ts's mode: the silent switch mutes, music keeps playing.
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
}
