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
 * - snap: a wake-up photo counted (grass, sun, pet, bed); beep: the morning code read
 * - pip: a quarter of the walk done
 * - loc_*: Loc's voice (tools/sounds/loc.py). Five pokes played round-robin, plus burrowing under
 *   the covers, popping back up, angry, and the zoomies. Synthesised like Pokémon cries, not real
 *   animal recordings, and each play is nudged up to ±2 semitones (Apple HIG: vary a repeated
 *   sound's pitch rather than ship more files) so twenty pokes never sound like one sample.
 */
const FILES = {
  tick: require('../../assets/sounds/tick.m4a'),
  pop: require('../../assets/sounds/pop.m4a'),
  thud: require('../../assets/sounds/thud.m4a'),
  chime: require('../../assets/sounds/chime.m4a'),
  sparkle: require('../../assets/sounds/sparkle.m4a'),
  lock: require('../../assets/sounds/lock.m4a'),
  snap: require('../../assets/sounds/snap.m4a'),
  beep: require('../../assets/sounds/beep.m4a'),
  pip: require('../../assets/sounds/pip.m4a'),
  loc_1: require('../../assets/sounds/loc_1.m4a'),
  loc_2: require('../../assets/sounds/loc_2.m4a'),
  loc_3: require('../../assets/sounds/loc_3.m4a'),
  loc_4: require('../../assets/sounds/loc_4.m4a'),
  loc_5: require('../../assets/sounds/loc_5.m4a'),
  loc_burrow: require('../../assets/sounds/loc_burrow.m4a'),
  loc_up: require('../../assets/sounds/loc_up.m4a'),
  loc_angry: require('../../assets/sounds/loc_angry.m4a'),
  loc_zoom: require('../../assets/sounds/loc_zoom.m4a'),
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
export function play(name: SoundName, volume = 1, rate = 1) {
  if (!soundsOn()) return;
  try {
    if (!moded) {
      moded = true;
      // Ambient: the silent switch mutes it, and other audio keeps playing under it.
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    const p = player(name);
    p.volume = volume;
    // A rate that moves the pitch with it (no time-stretch): Loc's voice varies this way.
    p.shouldCorrectPitch = false;
    p.setPlaybackRate(rate);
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

const POKES: SoundName[] = ['loc_1', 'loc_2', 'loc_3', 'loc_4', 'loc_5'];
let lastPoke = -1;

/** Up to ±2 semitones, so a repeated sound never lands identical. */
function nudge(semitones = 2) {
  return 2 ** (((Math.random() * 2 - 1) * semitones) / 12);
}

/** Loc being poked: one of his five noises, never the same one twice running. */
export function playLocPoke(volume = 0.9) {
  let i = Math.floor(Math.random() * (lastPoke < 0 ? POKES.length : POKES.length - 1));
  if (lastPoke >= 0 && i >= lastPoke) i += 1;
  lastPoke = i;
  play(POKES[i], volume, nudge());
}

/** Another of Loc's sounds (under the covers, back up, angry, the zoomies), its pitch nudged. */
export function playLoc(name: 'loc_burrow' | 'loc_up' | 'loc_angry' | 'loc_zoom', volume = 0.9) {
  play(name, volume, nudge(1));
}
