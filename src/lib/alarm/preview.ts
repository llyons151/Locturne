import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import type { AlarmSoundId } from './sounds';

/**
 * Hearing an alarm sound while picking it (Routine → Alarm → Sound), like the Clock app's list:
 * a tap plays that sound's 6-second preview, a second sound cuts off the first, and closing the
 * list stops it. Unlike the app's UI sounds (lib/sound.ts) it plays with the ring switch on silent,
 * as a sound you asked to hear, then hands the audio session back to them.
 */
const FILES: Record<AlarmSoundId, number> = {
  bells: require('../../../assets/sounds/alarm_bells.m4a'),
  sunrise: require('../../../assets/sounds/alarm_sunrise.m4a'),
  birdsong: require('../../../assets/sounds/alarm_birdsong.m4a'),
  loc: require('../../../assets/sounds/alarm_loc.m4a'),
  beeper: require('../../../assets/sounds/alarm_beeper.m4a'),
};

/** Roughly even loudness: the files are peak-normalised, and the beeper's peaks are all body. */
const VOLUME: Record<AlarmSoundId, number> = { bells: 1, sunrise: 0.9, birdsong: 0.8, loc: 1, beeper: 0.55 };

let current: AudioPlayer | null = null;

export function previewAlarmSound(id: AlarmSoundId) {
  stopAlarmPreview();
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
