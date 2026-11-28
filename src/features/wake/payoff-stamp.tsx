import { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { play } from '@/lib/sound';

import type { WeekReveal } from '../home/week-reveal';

/**
 * How the payoff's page lands (user 2026-11-28, "Stamp", picked from ten): the time slams down
 * with a thud and a shake, "Morning 11" rolls to 12 with a tick, then this week's days pop in one
 * at a time with a pop each, today last and loudest. All of it from when the page is shown.
 */
const KICKER_AT_MS = 520;
const WEEK_AT_MS = 900;
const WEEK_STAGGER_MS = 90;
/** The stamp's fall, and when it lands (the thud, the shake). */
const STAMP_MS = 300;
const LANDS_MS = 290;

/** The week's reveal while the page is (or isn't yet) shown. */
export const stampWeek = (shown: boolean): WeekReveal => ({ shown, kind: 'pop', delayMs: WEEK_AT_MS, staggerMs: WEEK_STAGGER_MS });

/** Runs `fn` `ms` after `on` turns true, once. */
function useAt(on: boolean, ms: number, fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => latest.current(), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
}

/** 0 until `on`, then to 1 `ms` later by `anim`; straight to 1 with reduced motion. */
function useProgress(on: boolean, reduced: boolean, ms: number, anim: (sv: SharedValue<number>) => void) {
  const p = useSharedValue(reduced && on ? 1 : 0);
  const run = useRef(anim);
  useEffect(() => {
    run.current = anim;
  });
  useEffect(() => {
    if (!on) {
      p.set(0);
      return;
    }
    if (reduced) {
      p.set(1);
      return;
    }
    const t = setTimeout(() => run.current(p), ms);
    return () => clearTimeout(t);
  }, [on, reduced, ms, p]);
  return p;
}

/** The time you got up, stamped down: big and tilted, falling to size, a thud and a shake as it lands. */
export function StampTime({ shown, value, unit, valueStyle, unitStyle, rowStyle }: {
  shown: boolean;
  value: string;
  unit: string;
  valueStyle: StyleProp<TextStyle>;
  unitStyle: StyleProp<TextStyle>;
  rowStyle: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const shake = useSharedValue(0);
  const p = useProgress(shown, reduced, 0, (sv) => sv.set(withTiming(1, { duration: STAMP_MS, easing: Easing.in(Easing.quad) })));
  useAt(shown && !reduced, LANDS_MS, () => {
    play('thud');
    haptic.thud();
    shake.set(
      withSequence(
        withTiming(-4, { duration: 40 }),
        withTiming(4, { duration: 50 }),
        withTiming(-2, { duration: 45 }),
        withTiming(0, { duration: 40 }),
      ),
    );
  });
  const style = useAnimatedStyle(() => {
    const v = p.get();
    return {
      opacity: Math.min(1, v * 3),
      transform: [{ translateX: shake.get() }, { scale: 2.3 - 1.3 * v }, { rotate: `${-7 * (1 - v)}deg` }],
    };
  });
  return (
    <Animated.View style={[rowStyle, style]}>
      <Text style={valueStyle}>{value}</Text>
      <Text style={unitStyle}>{unit}</Text>
    </Animated.View>
  );
}

/** "Morning 12" under the time: it fades in as "Morning 11" and the number rolls up. A milestone's own words just fade in. */
export function StampKicker({ shown, text, mornings, style }: { shown: boolean; text: string; mornings: number; style: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const counted = text === `Morning ${mornings}` && mornings > 1;
  const p = useProgress(shown, reduced, KICKER_AT_MS, (sv) => sv.set(withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) })));
  const roll = useProgress(shown && counted, reduced, KICKER_AT_MS + 220, (sv) =>
    sv.set(withTiming(1, { duration: 340, easing: Easing.bezier(0.3, 1.4, 0.5, 1) })),
  );
  useAt(shown && counted && !reduced, KICKER_AT_MS + 260, () => {
    play('tick', 0.8);
    haptic.tick();
  });
  const box = useAnimatedStyle(() => ({ opacity: p.get() }));
  const rollStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -roll.get() * LINE }] }));
  // The kicker's own top margin goes on the box, so the rolling number lines up with "Morning".
  const flat = [style, styles.flat];
  return (
    <Animated.View style={[styles.box, box]}>
      {counted ? (
        <View style={styles.row}>
          <Text style={flat}>{'Morning '}</Text>
          <View style={styles.window}>
            <Animated.View style={rollStyle}>
              <Text style={[flat, styles.line]}>{mornings - 1}</Text>
              <Text style={[flat, styles.line]}>{mornings}</Text>
            </Animated.View>
          </View>
        </View>
      ) : (
        <Text style={flat}>{text}</Text>
      )}
    </Animated.View>
  );
}

/** The week's sounds: a pop for each day won as it lands, today's loudest (with a thud), the rest with a tick. */
export function useWeekSounds(on: boolean, delays: { ms: number; won: boolean; today: boolean }[]) {
  const reduced = useReducedMotion();
  const key = delays.map((d) => `${d.ms}${d.won ? 'w' : ''}${d.today ? 't' : ''}`).join(',');
  const latest = useRef(delays);
  useEffect(() => {
    latest.current = delays;
  });
  useEffect(() => {
    if (!on || reduced) return;
    const timers = latest.current
      .filter((d) => d.won)
      .map((d) =>
        setTimeout(() => {
          play('pop', d.today ? 1 : 0.5);
          if (d.today) haptic.thud();
          else haptic.tick();
        }, d.ms + 60),
      );
    return () => timers.forEach(clearTimeout);
  }, [on, reduced, key]);
}

/** The kicker's line height (payoff-screen.tsx `kicker`). */
const LINE = 18;

const styles = StyleSheet.create({
  box: { alignItems: 'center', marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'center' },
  window: { height: LINE, overflow: 'hidden' },
  line: { height: LINE },
  flat: { marginTop: 0 },
});
