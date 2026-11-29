import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { SwitchRow } from '@/components/controls';
import { Card, ValueRow } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { alarmHome, getAlarmPrefs, setAlarmOn, setRingAgain } from '@/lib/alarm/controller';
import { ALARMS_READY } from '@/lib/alarm/flag';
import { alarmSound } from '@/lib/alarm/sounds';
import * as haptic from '@/lib/haptics';
import { Nocturne, Space, Type } from '@/theme';

import { clockParts } from '../wake/payoff';

/**
 * The alarm in the Routine (docs/ALARMS.md): one switch, rung at the morning start. Once it's on,
 * its sound (a list that plays each one, alarm-sound-sheet.tsx) and "Ring again until I'm up".
 * Nothing at all until `ALARMS_READY`, nor on a phone with nowhere to ring. Locked while asleep,
 * like the rest of the routine (`locked`).
 */
export function AlarmRows({ morningStart, locked }: { morningStart: number; locked: boolean }) {
  const home = !ALARMS_READY ? 'none' : alarmHome() === 'none' && __DEV__ ? 'preview' : alarmHome();
  const [prefs, setPrefs] = useState(getAlarmPrefs);
  const [denied, setDenied] = useState(false);
  // The sound sheet saves as it goes: read it back on the way back to the tab.
  useFocusEffect(useCallback(() => setPrefs(getAlarmPrefs()), []));
  if (home === 'none') return null;
  const at = clockParts(morningStart);
  const toggle = async (on: boolean) => {
    if (locked) return;
    haptic.tap();
    // Shown at once; iOS's prompt can take a moment, and a refusal puts it back.
    setPrefs((p) => ({ ...p, on }));
    const result = await setAlarmOn(on);
    setDenied(result === 'denied');
    setPrefs(getAlarmPrefs());
  };
  const toggleAgain = async (again: boolean) => {
    if (locked) return;
    haptic.tap();
    setPrefs((p) => ({ ...p, again }));
    await setRingAgain(again);
    setPrefs(getAlarmPrefs());
  };
  return (
    <>
      <View pointerEvents={locked ? 'none' : 'auto'} accessibilityState={{ disabled: locked }}>
        <Card style={locked ? styles.locked : undefined}>
          <SwitchRow title={home === 'notification' ? 'Alarm (notification)' : 'Alarm'} value={prefs.on} onChange={toggle} last={!prefs.on} />
          {prefs.on ? (
            <>
              <ValueRow title="Sound" value={alarmSound(prefs.sound).label} onPress={() => router.push('/alarm-sound')} hint="Opens the sounds" />
              <SwitchRow title="Ring again until I'm up" value={prefs.again} onChange={toggleAgain} last />
            </>
          ) : null}
        </Card>
      </View>
      <Text style={styles.foot}>
        {denied
          ? 'iOS said no. Turn alarms on for Locturne in Settings, then try again.'
          : prefs.on
            ? `Rings at ${at.value} ${at.unit}${home === 'notification' ? '' : ', even on Silent'}${prefs.again ? ', then 5 and 10 minutes later until you’re up' : ''}. Stopping it won’t wake your apps; getting up does. Keep your usual alarm for the first week too.`
            : `Ring at your morning start, ${at.value} ${at.unit}. Your apps still wake only once you’re up.`}
      </Text>
      {denied ? (
        <Text style={styles.link} onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="link">
          Open Settings
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  locked: { opacity: 0.45 },
  foot: { ...Type.secondary, color: Nocturne.text3, textAlign: 'center', marginTop: -Space.s, marginBottom: Space.l, paddingHorizontal: Space.l },
  link: { ...Type.secondary, color: Nocturne.text, fontWeight: '600', textAlign: 'center', marginTop: -Space.m, marginBottom: Space.l },
});
