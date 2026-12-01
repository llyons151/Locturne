import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { sym, type Symbol } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { closeSleepSheet } from '@/features/nap/sleep-sheet';
import { alarmAccessLost, getAlarmPrefs, setAlarmOn, setAlarmSound } from '@/lib/alarm/controller';
import { previewAlarmSound, stopAlarmPreview } from '@/lib/alarm/preview';
import { ALARM_SOUNDS, type AlarmSoundId } from '@/lib/alarm/sounds';
import * as haptic from '@/lib/haptics';
import { getRoutine } from '@/lib/routine';
import { Nocturne } from '@/theme';

import { clockParts } from '../wake/payoff';
import { alarmHomeNow } from './alarm-tile';
import { gridStyles as styles } from './method-sheet';

/** How long a tap plays the sound (user 2026-11-29). */
const TASTE_MS = 3500;

/** Each sound's symbol on its square (SF Symbol, Material name for Android and the web); a sound the list gains later gets a speaker. */
const ICON: Record<string, Symbol> = {
  firebell: sym('bell.fill', 'notifications'),
  siren: sym('light.beacon.max.fill', 'emergency_home'),
  caralarm: sym('car.fill', 'directions_car'),
  loc: sym('pawprint.fill', 'pets'),
  panic: sym('exclamationmark.triangle.fill', 'warning'),
  dracula: sym('moon.stars.fill', 'bedtime'),
  wakey: sym('sun.max.fill', 'wb_sunny'),
  diva: sym('music.mic', 'mic'),
  barnyard: sym('bird.fill', 'flutter_dash'),
};
const SPEAKER = sym('speaker.wave.2.fill', 'volume_up');
const OFF = sym('bell.slash.fill', 'notifications_off');

type Pick = AlarmSoundId | 'off';

/**
 * The alarm (docs/ALARMS.md), opened from its tile on the Routine tab: the method grid's look
 * (method-sheet.tsx), one square per sound and Off last, just over Done (user 2026-11-29). A sound's
 * tap picks it, turns the alarm on and plays 3.5 seconds of it; Off turns it off. The picked one is
 * filled moon-white. It saves as it goes.
 */
export function AlarmSheet() {
  const home = alarmHomeNow();
  const [picked, setPicked] = useState<Pick>(() => {
    const prefs = getAlarmPrefs();
    return prefs.on && !alarmAccessLost() ? prefs.sound : 'off';
  });
  // Turned off in Settings since it was set: says so from the start.
  const [denied, setDenied] = useState(alarmAccessLost);
  // The morning start the Routine tab shows (an edit waiting for bedtime included), else the routine in force.
  const { at: shown } = useLocalSearchParams<{ at?: string }>();
  const at = clockParts(shown !== undefined && Number.isFinite(Number(shown)) ? Number(shown) : getRoutine().morningStart);
  useEffect(() => () => stopAlarmPreview(), []);

  const pick = async (next: Pick) => {
    haptic.tap();
    if (next === 'off') {
      stopAlarmPreview();
      setPicked('off');
      setDenied(false);
      await setAlarmOn(false);
      return;
    }
    previewAlarmSound(next, TASTE_MS);
    // Shown at once; iOS's prompt can take a moment, and a refusal puts it back to Off.
    setPicked(next);
    await setAlarmSound(next).catch(() => {});
    if (!getAlarmPrefs().on) {
      const result = await setAlarmOn(true);
      setDenied(result === 'denied');
      if (result !== 'on') setPicked('off');
    }
  };

  const done = () => {
    haptic.done();
    stopAlarmPreview();
    closeSleepSheet();
  };

  const body = denied
    ? 'iOS said no. Turn alarms on for Locturne in Settings, then try again.'
    : picked === 'off'
      ? `Pick one to ring at your morning start, ${at.value} ${at.unit}.`
      : `Rings at ${at.value} ${at.unit}${home === 'notification' ? '' : ', even on Silent'}. Getting up wakes your apps, not stopping it.`;

  const squares: { id: Pick; label: string; icon: Symbol }[] = [
    ...ALARM_SOUNDS.map((s) => ({ id: s.id as Pick, label: s.label, icon: ICON[s.id] ?? SPEAKER })),
    { id: 'off', label: 'Off', icon: OFF },
  ];
  const rows: (typeof squares)[] = [];
  for (let i = 0; i < squares.length; i += 3) rows.push(squares.slice(i, i + 3));

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          Alarm
        </Text>
        <Text style={styles.body}>{body}</Text>
        {denied ? (
          <Text style={[styles.body, { color: Nocturne.text, fontWeight: '600' }]} onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="link">
            Open Settings
          </Text>
        ) : null}
      </View>
      <View style={styles.grid} accessibilityRole="radiogroup">
        {rows.map((row) => (
          <View key={row[0].id} style={styles.row}>
            {row.map((s) => {
              const on = s.id === picked;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => pick(s.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={s.label}
                  accessibilityHint={s.id === 'off' ? 'Turns the alarm off' : 'Picks it and plays it'}
                  style={({ pressed }) => [styles.square, styles.card, on && styles.cardOn, pressed && styles.pressed]}
                >
                  <View style={[styles.tile, on && styles.tileOn]}>
                    <SymbolView name={s.icon} size={18} tintColor={on ? Nocturne.onCta : Nocturne.text} />
                  </View>
                  <Text style={[styles.cardTitle, on && styles.cardTitleOn]} numberOfLines={2}>
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
            {/* A short last row keeps its squares' size. */}
            {Array.from({ length: 3 - row.length }, (_, i) => (
              <View key={i} style={[styles.square, styles.card, styles.ghost]} />
            ))}
          </View>
        ))}
      </View>
      <Pressable onPress={done} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.buttonLabel}>Done</Text>
      </Pressable>
    </View>
  );
}
