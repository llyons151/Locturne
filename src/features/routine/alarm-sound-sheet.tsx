import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { sym } from '@/components/grouped-list';
import { Text } from '@/components/text';
import { closeSleepSheet, SHEET_PADDING } from '@/features/nap/sleep-sheet';
import { getAlarmPrefs, setAlarmSound } from '@/lib/alarm/controller';
import { previewAlarmSound, stopAlarmPreview } from '@/lib/alarm/preview';
import { ALARM_SOUNDS, type AlarmSoundId } from '@/lib/alarm/sounds';
import * as haptic from '@/lib/haptics';
import { DisplayFont, Nocturne, Space, Type } from '@/theme';

/** How long a preview plays (tools/sounds/alarms.py `PREVIEW_SEC`), to drop its speaker after. */
const PREVIEW_MS = 6000;

/**
 * The alarm's sound, in the Sleep sheet's floating card like the Routine's other settings
 * (method-sheet.tsx): a list of the sounds, the picked one filled moon-white (the app's one way of
 * saying "picked"). A tap picks it, saves it at once, and plays it, as the Clock app's list does;
 * the one playing shows a speaker. Done, or any close, stops it.
 */
export function AlarmSoundSheet() {
  const [picked, setPicked] = useState<AlarmSoundId>(() => getAlarmPrefs().sound);
  const [playing, setPlaying] = useState<AlarmSoundId | null>(null);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setPlaying(null), PREVIEW_MS);
    return () => clearTimeout(timer);
  }, [playing]);
  useEffect(() => () => stopAlarmPreview(), []);

  const pick = (id: AlarmSoundId) => {
    haptic.tap();
    // The one playing, tapped again, stops: as in Clock.
    if (id === picked && playing === id) {
      stopAlarmPreview();
      setPlaying(null);
      return;
    }
    previewAlarmSound(id);
    setPlaying(id);
    if (id !== picked) {
      setPicked(id);
      setAlarmSound(id).catch(() => {});
    }
  };

  const done = () => {
    haptic.done();
    stopAlarmPreview();
    closeSleepSheet();
  };

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          Alarm sound
        </Text>
        <Text style={styles.body}>Tap one to hear it. It starts soft and gets louder.</Text>
      </View>
      <View style={styles.list} accessibilityRole="radiogroup">
        {ALARM_SOUNDS.map((s) => {
          const on = s.id === picked;
          return (
            <Pressable
              key={s.id}
              onPress={() => pick(s.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={s.label}
              accessibilityHint="Plays it"
              style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && styles.pressed]}
            >
              <Text style={[styles.label, on && styles.labelOn]}>{s.label}</Text>
              {playing === s.id ? (
                <SymbolView name={sym('speaker.wave.2.fill', 'volume_up')} size={17} tintColor={on ? Nocturne.onCta : Nocturne.text2} />
              ) : on ? (
                <SymbolView name={sym('checkmark', 'check')} size={15} weight="semibold" tintColor={Nocturne.onCta} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={done} accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.buttonLabel}>Done</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: SHEET_PADDING, paddingTop: Space.m, gap: Space.l },
  head: { gap: Space.xs, alignItems: 'center' },
  title: { ...DisplayFont, color: Nocturne.text, fontSize: 19, lineHeight: 24, textAlign: 'center', marginTop: Space.xs },
  body: { ...Type.secondary, color: Nocturne.text2, textAlign: 'center' },
  list: { gap: 8 },
  // The method grid's frosted panes, as rows; the picked one moon-white.
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.l,
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  rowOn: { backgroundColor: Nocturne.cta },
  label: { color: Nocturne.text, fontSize: 16, fontWeight: '600' },
  labelOn: { color: Nocturne.onCta },
  button: {
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: Nocturne.cta,
  },
  buttonLabel: { color: Nocturne.onCta, fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
