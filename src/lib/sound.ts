import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { sharedGet, sharedSet } from '@/lib/screen-time';

/**
 * The app's few sounds (user 2026-11-28: "add the sounds where it makes sense"), made by
 * tools/sounds/make.py. Short and quiet, always next to a haptic that already fires, never on a
 * plain button tap. They follow the ring/silent switch (iOS's ambient mode: silent mode mutes
 * them) and mix with whatever is playing, so music never stops for a tick. One switch in Settings.
 *
 * - tick: a rep, a second of the dance, a digit landing
 * - pop: a day landing in the week
 * - thud: the payoff's time stamping down
 * - chime: the apps waking (a wake-up done), the moon up
 * - sparkle: a new moon
 * - lock: the apps going to sleep (Sleep now, bedtime armed)
 */
const FILES = {
  tick: require('../../assets/sounds/tick.m4a'),
  pop: require('../../assets/sounds/pop.m4a'),
  thud: require('../../assets/sounds/thud.m4a'),
  chime: require('../../assets/sounds/chime.m4a'),
  sparkle: require('../../assets/sounds/sparkle.m4a'),
  lock: require('../../assets/sounds/lock.m4a'),
} as const;

export type SoundName = keyof typeof FILES;

const KEY = 'sounds.on';

/** On unless switched off in Settings. */
export function soundsOn(): boolean {
  return sharedGet<boolean>(KEY) !== false;
}

export function setSoundsOn(on: boolean) {
  sharedSet(KEY, on);
}

let moded = false;
const players = new Map<SoundName, AudioPlayer>();

function player(name: SoundName): AudioPlayer {
  let p = players.get(name);
  if (!p) {
    p = createAudioPlayer(FILES[name]);
    players.set(name, p);
  }
  return p;
}

/** Plays `name` from its start. A sound that can't play is skipped: it must never break the flow. */
export function play(name: SoundName, volume = 1) {
  if (!soundsOn()) return;
  try {
    if (!moded) {
      moded = true;
      // Ambient: the silent switch mutes it, and other audio keeps playing under it.
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    const p = player(name);
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // No audio (a test, an old build without the module): silent is fine.
  }
}

/** Loads every sound ahead of a moment that needs them on time (the payoff). */
export function preload(...names: SoundName[]) {
  if (!soundsOn()) return;
  try {
    names.forEach(player);
  } catch {
    // As above.
  }
}
