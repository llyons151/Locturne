import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { sym, type Symbol } from '@/components/grouped-list';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { Nocturne, Space, Type } from '@/theme';

import { span } from './nap-motion';

type List = 'night' | 'block';

/**
 * The Sleep sheet's row. Before a nap: the split row (split-choice.tsx's look), Bedtime apps or
 * Pick apps. During one: what's asleep on the left and a small "+ Add" button on the right
 * (user's pick, 2026-11-28, "3 · Status pill + Add chip").
 *
 * One pane of glass does both jobs: the chosen half's highlight, which slides and shrinks into
 * the Add button as the nap starts (`t`, nap-motion.ts), so nothing pops in. The halves' words
 * fade first, and what's asleep and "+ Add" come in once the pane has landed. The row keeps its
 * height either way, so the sheet doesn't change size.
 */
export function NapRow({
  t,
  napping,
  list,
  picksDetail,
  asleepTitle,
  asleepDetail,
  onChoose,
  onPickAgain,
  onAdd,
}: {
  /** The sheet's change clock: 0 picking, 1 running. */
  t: SharedValue<number>;
  napping: boolean;
  list: List;
  /** The Pick apps half's grey line ("3 picks", "Just this session"). */
  picksDetail: string;
  /** What's asleep, while running: "Your picks" over "3 picks asleep". */
  asleepTitle: string;
  asleepDetail: string;
  onChoose: (list: List) => void;
  /** Pick apps tapped while it's already chosen: Apple's picker again. */
  onPickAgain: () => void;
  onAdd: () => void;
}) {
  const [width, setWidth] = useState(0);
  // The highlight sliding between the halves when the choice changes, before any nap.
  const side = useSharedValue(list === 'block' ? 1 : 0);
  useEffect(() => {
    side.set(withTiming(list === 'block' ? 1 : 0, { duration: 260 }));
  }, [list, side]);

  const half = (width - PAD * 2) / 2;
  const pane = useAnimatedStyle(() => {
    const p = span(t.value, 140, 700);
    const from = PAD + side.value * half;
    const to = width - PAD - ADD_WIDTH;
    return { left: from + (to - from) * p, width: half + (ADD_WIDTH - half) * p, opacity: width ? 1 : 0 };
  });
  const words = useAnimatedStyle(() => ({ opacity: 1 - span(t.value, 0, 160) }));
  const status = useAnimatedStyle(() => {
    const p = span(t.value, 560, 860);
    return { opacity: p, transform: [{ translateY: 5 * (1 - p) }] };
  });
  const add = useAnimatedStyle(() => {
    const p = span(t.value, 640, 940);
    return { opacity: p, transform: [{ translateY: 5 * (1 - p) }] };
  });

  const asleepIcon: Symbol = list === 'night' ? sym('moon.zzz.fill', 'bedtime') : sym('square.grid.2x2.fill', 'apps');

  return (
    <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View pointerEvents="none" style={[styles.pane, pane]} />

      {/* Before: the two halves. Hidden from touch and VoiceOver while running. */}
      <Animated.View
        style={[styles.halves, words]}
        pointerEvents={napping ? 'none' : 'auto'}
        accessibilityRole="radiogroup"
        accessibilityElementsHidden={napping}
        importantForAccessibility={napping ? 'no-hide-descendants' : 'auto'}
      >
        <Half
          icon={sym('moon.zzz.fill', 'bedtime')}
          title="Bedtime apps"
          detail="Your bedtime list"
          selected={list === 'night'}
          onPress={() => onChoose('night')}
        />
        <Half
          icon={sym('square.grid.2x2.fill', 'apps')}
          title="Pick apps"
          detail={picksDetail}
          selected={list === 'block'}
          onPress={() => (list === 'block' ? onPickAgain() : onChoose('block'))}
        />
      </Animated.View>

      {/* During: what's asleep, and the Add button where the pane lands. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.status, status]}
        accessible={napping}
        accessibilityElementsHidden={!napping}
        importantForAccessibility={napping ? 'yes' : 'no-hide-descendants'}
        accessibilityLabel={`${asleepTitle}. ${asleepDetail}`}
      >
        <View style={[styles.icon, styles.iconOn]}>
          <SymbolView name={asleepIcon} size={13} tintColor={Nocturne.onCta} />
        </View>
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {asleepTitle}
          </Text>
          <Text style={styles.detail} numberOfLines={1}>
            {asleepDetail}
          </Text>
        </View>
      </Animated.View>
      <Animated.View style={[styles.add, add]} pointerEvents={napping ? 'auto' : 'none'}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onAdd();
          }}
          disabled={!napping}
          accessibilityRole="button"
          accessibilityLabel="Add apps"
          accessibilityElementsHidden={!napping}
          importantForAccessibility={napping ? 'yes' : 'no-hide-descendants'}
          style={({ pressed }) => [styles.addPress, pressed && styles.pressed]}
        >
          <SymbolView name={sym('plus', 'add')} size={13} weight="semibold" tintColor={Nocturne.text} />
          <Text style={styles.addLabel}>Add</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** One half of the split, as split-choice.tsx draws it, minus its own highlight (the row's pane is it). */
function Half({ icon, title, detail, selected, onPress }: { icon: Symbol; title: string; detail: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${detail}`}
      style={({ pressed }) => [styles.half, pressed && styles.pressed]}
    >
      <View style={[styles.icon, selected && styles.iconOn]}>
        <SymbolView name={icon} size={13} tintColor={selected ? Nocturne.onCta : Nocturne.text2} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, !selected && styles.titleOff]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}

/** The row's inside padding, and the Add button's width once the pane lands. */
const PAD = 4;
const ADD_WIDTH = 92;
const GLASS = 'rgba(255, 255, 255, 0.07)';

const styles = StyleSheet.create({
  // split-choice.tsx's split and half, so the row looks the same as before.
  row: { borderRadius: 22, borderCurve: 'continuous', backgroundColor: GLASS, padding: PAD },
  pane: { position: 'absolute', top: PAD, bottom: PAD, borderRadius: 18, borderCurve: 'continuous', backgroundColor: 'rgba(255, 255, 255, 0.1)' },
  halves: { flexDirection: 'row', alignItems: 'center' },
  half: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.s,
    paddingVertical: Space.m,
    paddingHorizontal: Space.s,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  pressed: { opacity: 0.7 },
  icon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: GLASS },
  iconOn: { backgroundColor: Nocturne.accent ?? Nocturne.text },
  text: { flexShrink: 1 },
  title: { color: Nocturne.text, fontSize: 15, fontWeight: '600' },
  titleOff: { color: Nocturne.text2 },
  detail: { ...Type.caption, color: Nocturne.text2 },
  status: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD + Space.m,
    right: PAD + ADD_WIDTH + Space.s,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.s,
  },
  add: { position: 'absolute', top: PAD, bottom: PAD, right: PAD, width: ADD_WIDTH },
  addPress: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  addLabel: { color: Nocturne.text, fontSize: 15, fontWeight: '600' },
});
