import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';

import { MenuRow, SwitchRow } from '@/components/controls';
import { sym, ValueRow } from '@/components/grouped-list';
import * as haptic from '@/lib/haptics';

import { BLOCK_WON_DEFAULTS, blockLength, blockWonTuning, demoBlock, startDemoBlock } from '../../nap/block-won';
import { pickAppState } from '../state-lab/app-states';

/*
 * Developer → Block victory (dev and preview builds): plays the Block now victory on a made-up
 * block, from the sleeping Home counting down or straight away, with every knob it has: the
 * block's length, what slept, how long Home counts down first, and the animation's speed, rise,
 * moon size and sounds. A real block plays it too: start a Block now from the Sleep button and
 * let it run out (15 minutes at least).
 */

type Slept = 'p1' | 'p3' | 'p8' | 'night';
/** The made-up block, kept while the app runs. */
const demo = { minutes: 130, slept: 'p3' as Slept, countdownS: 7 };
const DEMO_DEFAULTS = { ...demo };

const LENGTHS = [15, 30, 45, 60, 90, 130, 180, 240, 360].map((m) => ({ value: m, label: blockLength(m * 60_000) }));
const SLEPT: { value: Slept; label: string }[] = [
  { value: 'p1', label: '1 pick' },
  { value: 'p3', label: '3 picks' },
  { value: 'p8', label: '8 picks' },
  { value: 'night', label: 'Bedtime apps' },
];
const COUNTDOWNS = [3, 7, 15, 30, 60].map((s) => ({ value: s, label: `${s} s` }));
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2].map((x) => ({ value: x, label: x === 1 ? 'Normal' : `${x}×` }));
const RISES = [1100, 1400, 1700, 2200, 3000].map((ms) => ({ value: ms, label: `${(ms / 1000).toFixed(1)} s` }));
const SIZES = [
  { value: 0.6, label: 'Small' },
  { value: 0.72, label: 'Smaller' },
  { value: 0.86, label: 'Default' },
  { value: 1, label: 'Bigger' },
  { value: 1.15, label: 'Big' },
];

type GroupProps = { label?: string; note?: string; children: ReactNode };
type IconOf = (ios: Parameters<typeof sym>[0], android: Parameters<typeof sym>[1]) => { iconTint: string; icon: ReturnType<typeof sym> };

/** Plays the made-up block: Home asleep for `countdownS`, then the victory. */
function play(countdownS: number) {
  haptic.done();
  const list = demo.slept === 'night' ? 'night' : 'block';
  const picks = demo.slept === 'p1' ? 1 : demo.slept === 'p8' ? 8 : 3;
  startDemoBlock(demo.minutes, countdownS * 1000, list, picks);
  // A Home that wears the made-up block, with no FAKE bar (app-states.ts `nap-ending`).
  pickAppState('nap-ending');
  // Home is the tab under this page: back to it rather than stack a second Home.
  router.navigate('/');
}

export function BlockWonSection({ Group, icon }: { Group: (props: GroupProps) => ReactNode; icon: IconOf }) {
  const [, redraw] = useState(0);
  const set = (change: () => void) => {
    haptic.tap();
    change();
    redraw((n) => n + 1);
  };
  // Back here after a demo: Home goes back to the real state.
  useFocusEffect(
    useCallback(() => {
      const b = demoBlock();
      if (b && b.end < Date.now()) pickAppState(null);
    }, []),
  );

  return (
    <>
      <Group
        label="Block victory"
        note="Plays the Block now victory on a made-up block. From the sleeping Home: Home counts the block out, then the moon rises into the victory. Show it now skips the wait. A real Block now plays it too, once it runs its whole length."
      >
        <ValueRow {...icon('play.circle', 'play_circle')} title="Play from the sleeping Home" value="" onPress={() => play(demo.countdownS)} last />
        <ValueRow {...icon('forward.end', 'skip_next')} title="Show it now" value="" onPress={() => play(0.6)} last />
      </Group>
      <Group label="The block" note="What the made-up block was: its length, what slept, and how long Home shows it asleep before it ends.">
        <MenuRow {...icon('clock', 'schedule')} title="Length" value={demo.minutes} options={LENGTHS} onChange={(v) => set(() => (demo.minutes = v))} last />
        <MenuRow {...icon('app.badge', 'apps')} title="What slept" value={demo.slept} options={SLEPT} onChange={(v) => set(() => (demo.slept = v))} last />
        <MenuRow {...icon('timer', 'timer')} title="Home counts down" value={demo.countdownS} options={COUNTDOWNS} onChange={(v) => set(() => (demo.countdownS = v))} last />
      </Group>
      <Group label="The animation" note="Applies from the next play, real blocks included. Speed scales every step, in and out.">
        <MenuRow {...icon('speedometer', 'speed')} title="Speed" value={blockWonTuning.speed} options={SPEEDS} onChange={(v) => set(() => (blockWonTuning.speed = v))} last />
        <MenuRow {...icon('arrow.up.circle', 'arrow_circle_up')} title="Moon rise" value={blockWonTuning.moonMs} options={RISES} onChange={(v) => set(() => (blockWonTuning.moonMs = v))} last />
        <MenuRow {...icon('moon.circle', 'dark_mode')} title="Moon size" value={blockWonTuning.moonSize} options={SIZES} onChange={(v) => set(() => (blockWonTuning.moonSize = v))} last />
        <SwitchRow
          {...icon('speaker.wave.2', 'volume_up')}
          title="Sounds and haptics"
          value={blockWonTuning.sounds}
          onChange={(on) => set(() => (blockWonTuning.sounds = on))}
          last
        />
        <ValueRow
          {...icon('arrow.counterclockwise', 'replay')}
          title="Back to defaults"
          value=""
          onPress={() =>
            set(() => {
              Object.assign(blockWonTuning, BLOCK_WON_DEFAULTS);
              Object.assign(demo, DEMO_DEFAULTS);
            })
          }
          last
        />
      </Group>
    </>
  );
}
