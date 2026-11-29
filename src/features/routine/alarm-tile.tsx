import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GLASS_RADIUS } from '@/components/glass-card';
import { Card, sym } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { alarmHome, getAlarmPrefs } from '@/lib/alarm/controller';
import type { AlarmPrefs } from '@/lib/alarm/plan';
import { ALARMS_READY } from '@/lib/alarm/flag';
import * as haptic from '@/lib/haptics';
import { Nocturne, Type } from '@/theme';

import { clockParts } from '../wake/payoff';
import { tileStyles } from './method-picker';

export type AlarmHome = ReturnType<typeof alarmHome> | 'preview';

/**
 * Where the alarm rings, or 'none': nothing at all until `ALARMS_READY`, nor on a phone with
 * nowhere to ring. The dev build previews it anyway.
 */
export function alarmHomeNow(): AlarmHome {
  if (!ALARMS_READY) return 'none';
  const home = alarmHome();
  return home === 'none' && __DEV__ ? 'preview' : home;
}

/** The alarm's settings, read again on the way back from its sheet. */
export function useAlarmPrefs(): AlarmPrefs {
  const [prefs, setPrefs] = useState(getAlarmPrefs);
  useFocusEffect(useCallback(() => setPrefs(getAlarmPrefs()), []));
  return prefs;
}

/**
 * The alarm, beside how you get up on the Routine tab (user 2026-11-29, mockup 10 "Fills white
 * when on"): "Off ›" until it's set, then filled moon-white with its time. The whole tile opens the
 * alarm's sheet (alarm-sheet.tsx), where it's turned on and its sound and ring-again live.
 */
export function AlarmTile({ prefs, morningStart, locked }: { prefs: AlarmPrefs; morningStart: number; locked: boolean }) {
  const at = clockParts(morningStart);
  const on = prefs.on;
  const ink = on ? Nocturne.onCta : Nocturne.text;
  const body = (
    <>
      <View style={[tileStyles.icon, on && styles.iconOn]}>
        <SymbolView name={sym('alarm', 'alarm')} size={19} tintColor={ink} />
      </View>
      <View style={tileStyles.words}>
        <Text style={[tileStyles.title, on && { color: ink }]}>Alarm</Text>
        <Text style={[tileStyles.detail, on && styles.detailOn]}>{on ? `${at.value} ${at.unit} ›` : 'Off ›'}</Text>
      </View>
    </>
  );
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push({ pathname: '/alarm', params: { at: String(morningStart) } });
      }}
      disabled={locked}
      accessibilityRole="button"
      accessibilityLabel={on ? `Alarm, on, ${at.value} ${at.unit}` : 'Alarm, off'}
      accessibilityHint="Opens the alarm."
      style={({ pressed }) => [tileStyles.slot, pressed && tileStyles.pressed]}
    >
      {on ? <View style={[tileStyles.pad, styles.on]}>{body}</View> : <Card style={tileStyles.card}><View style={tileStyles.pad}>{body}</View></Card>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The app's one way of saying "on" or "picked": filled moon-white (the method grid, the sound list).
  on: { flex: 1, borderRadius: GLASS_RADIUS, borderCurve: 'continuous', backgroundColor: Nocturne.cta },
  iconOn: { backgroundColor: 'rgba(0, 0, 0, 0.07)' },
  detailOn: { ...Type.secondary, color: 'rgba(0, 0, 0, 0.55)' },
});

