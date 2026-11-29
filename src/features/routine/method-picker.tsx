import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/grouped-list';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { Nocturne, Space, Type } from '@/theme';

import { type MethodPickerProps } from './method-picker-types';

/**
 * How you get up, as the left of two tiles on the Routine tab, the alarm on the right (user
 * 2026-11-29, mockup 10; before, a full-width card that pushed the page past the screen). The tile
 * opens the grid of ways in the Sleep sheet's floating card (/wake-method); the line under the name
 * is the way's one setting ("200 steps ›", "Set up code ›"), which opens that setting instead.
 * The grid saves for itself, and the screen reloads on focus as the sheet closes.
 */
export function MethodTile({ options, selected, detail, setup }: MethodPickerProps) {
  const current = options.find((o) => o.value === selected) ?? options[0];
  const open = () => {
    haptic.tap();
    router.push('/wake-method');
  };
  // Two tap areas, not one inside the other (a button can't hold a button on the web): the whole
  // tile opens the ways, from a layer behind the words, and the setting's link sits on top of it.
  return (
    <View style={tileStyles.slot}>
      <Card style={tileStyles.card}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`How you get up: ${current.title}`}
          accessibilityHint="Opens the ways to get up."
          style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressedLayer]}
        />
        <View style={tileStyles.pad} pointerEvents="box-none">
          <View style={tileStyles.icon} pointerEvents="none">
            <SymbolView name={current.icon} size={19} tintColor={Nocturne.text} />
          </View>
          <View style={tileStyles.words} pointerEvents="box-none">
            <Text style={tileStyles.title} numberOfLines={1} pointerEvents="none">
              {current.title}
            </Text>
            {setup ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  setup.onPress();
                }}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={setup.label}
                accessibilityHint={setup.hint}
                style={({ pressed }) => [styles.link, pressed && tileStyles.pressed]}
              >
                <Text style={tileStyles.detail} numberOfLines={1}>{`${setup.label} ›`}</Text>
              </Pressable>
            ) : (
              <Text style={tileStyles.detail} numberOfLines={1} pointerEvents="none">
                {detail}
              </Text>
            )}
          </View>
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  // Pressing the tile dims it, as a pressed row does.
  pressedLayer: { backgroundColor: 'rgba(255, 255, 255, 0.05)' },
  link: { alignSelf: 'flex-start' },
});

/** Shared with the alarm's tile (alarm-tile.tsx), so the two match edge for edge. */
export const tileStyles = StyleSheet.create({
  slot: { flex: 1 },
  card: { flex: 1, marginBottom: 0 },
  pad: { flex: 1, padding: Space.l, gap: Space.m },
  pressed: { opacity: 0.6 },
  // The way's icon on a frosted square, as before.
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: Nocturne.frost,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { gap: 2 },
  title: { color: Nocturne.text, fontSize: 17, fontWeight: '700' },
  detail: { ...Type.secondary, color: Nocturne.text2 },
});
