import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, sym } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { alarmAccessLost, alarmHome, getAlarmPrefs } from '@/lib/alarm/controller';
import type { AlarmPrefs } from '@/lib/alarm/plan';
import { alarmSound } from '@/lib/alarm/sounds';
import { ALARMS_READY } from '@/lib/alarm/flag';
import * as haptic from '@/lib/haptics';
import { Nocturne } from '@/theme';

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
 * The alarm, beside how you get up on the Routine tab: the same dark card as the wake-up tile,
 * "Off ›" until it's set, then the sound's name (user 2026-11-29: never filled white). The whole tile
 * opens the alarm's sheet (alarm-sheet.tsx), where it's turned on and its sound and ring-again live.
 */
export function AlarmTile({ prefs, morningStart, locked }: { prefs: AlarmPrefs; morningStart: number; locked: boolean }) {
  const at = clockParts(morningStart);
  // Permission turned off in Settings: it can't ring, so it says Off (bug sweep 2026-11-30 #2).
  const on = prefs.on && !alarmAccessLost();
  const sound = alarmSound(prefs.sound).label;
  const body = (
    <>
      <View style={tileStyles.icon}>
        <SymbolView name={sym('alarm', 'alarm')} size={19} tintColor={Nocturne.text} />
      </View>
      <View style={tileStyles.words}>
        <Text style={tileStyles.title}>Alarm</Text>
        <Text style={tileStyles.detail} numberOfLines={1}>
          {on ? `${sound} ›` : 'Off ›'}
        </Text>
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
      accessibilityLabel={on ? `Alarm, ${sound}, ${at.value} ${at.unit}` : 'Alarm, off'}
      accessibilityHint="Opens the alarm."
      style={({ pressed }) => [tileStyles.slot, pressed && tileStyles.pressed]}
    >
      <Card style={tileStyles.card}>
        <View style={tileStyles.pad}>{body}</View>
      </Card>
    </Pressable>
  );
}

