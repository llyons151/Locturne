import { SymbolView } from 'expo-symbols';
import { type PropsWithChildren, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import { sym } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { Nocturne, Space, Type } from '@/theme';

import { dayLabel, type WeekDay } from './week';
import { dayDelayMs, type WeekReveal } from './week-reveal';

/**
 * The week's day dots outside a SwiftUI page (the morning payoff). On iPhone (week-strip.ios.tsx)
 * they're Home's SwiftUI dots with the mist inside; this is the web preview's look-alike.
 */
export function WeekStrip({ days, reduced, reveal }: { days: WeekDay[]; reduced: boolean; reveal?: WeekReveal }) {
  return (
    <View style={styles.week}>
      {days.map((day, i) => (
        <RevealDay key={day.key} reveal={reduced ? undefined : reveal} delayMs={reveal ? dayDelayMs(reveal, days, i) : 0} today={day.today}>
        <View style={styles.day} accessible accessibilityLabel={dayLabel(day)}>
          <Text style={[styles.dayLetter, day.today && styles.dayLetterToday]}>{day.letter}</Text>
          <View style={[styles.dot, day.done && styles.dotDone, day.today && styles.dotToday, day.future && styles.dotFuture]}>
            {day.done ? <SymbolView name={sym('checkmark', 'check')} size={12} weight="bold" tintColor={Nocturne.bg} /> : null}
          </View>
        </View>
        </RevealDay>
      ))}
    </View>
  );
}

/** One day of a revealed week (week-reveal.ts): hidden until `shown`, then in its turn. */
function RevealDay({ reveal, delayMs, today, children }: PropsWithChildren<{ reveal?: WeekReveal; delayMs: number; today: boolean }>) {
  const p = useSharedValue(reveal && !reveal.shown ? 0 : 1);
  const shown = reveal?.shown ?? true;
  const kind = reveal?.kind;
  useEffect(() => {
    if (!kind) return;
    if (!shown) {
      p.set(0);
      return;
    }
    const springy = kind === 'pop' || kind === 'drop' || (kind === 'flip' && today);
    p.set(
      withDelay(
        delayMs,
        springy
          ? withSpring(1, { damping: today ? 9 : 13, stiffness: 260, mass: 0.8 })
          : withTiming(1, { duration: kind === 'fade' ? 420 : kind === 'flip' ? 260 : 220, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [shown, kind, delayMs, today, p]);
  const style = useAnimatedStyle(() => {
    const v = p.get();
    const seen = Math.min(1, Math.max(0, v * 1.6));
    if (kind === 'flip') return { opacity: seen, transform: [{ scaleX: Math.max(0.01, v) }] };
    if (kind === 'pop') return { opacity: seen, transform: [{ scale: 0.3 + 0.7 * v }] };
    if (kind === 'drop') return { opacity: seen, transform: [{ translateY: (1 - v) * -36 }] };
    return { opacity: Math.min(1, Math.max(0, v)) };
  });
  if (!kind) return <>{children}</>;
  return <Animated.View style={style}>{children}</Animated.View>;
}

const DOT = 32;

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  day: { alignItems: 'center', gap: Space.s },
  dayLetter: { ...Type.caption, color: Nocturne.text3 },
  dayLetterToday: { color: Nocturne.text, fontWeight: '600' },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 1.5,
    borderColor: Nocturne.edge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: Nocturne.text, borderColor: Nocturne.text },
  dotToday: { borderColor: Nocturne.text, borderWidth: 2 },
  dotFuture: { opacity: 0.4 },
});
