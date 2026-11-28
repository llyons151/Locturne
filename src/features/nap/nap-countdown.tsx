import { StyleSheet } from 'react-native';

import { Text } from '@/components/text';
import { NUMBER_FONT, Nocturne } from '@/theme';

/** The web and Android stand-in for nap-countdown.ios.tsx: the same clock, without the roll. */
export function NapCountdown({ text }: { text: string; seconds: number }) {
  return (
    <Text style={styles.clock} maxFontSizeMultiplier={1.1}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  clock: { ...NUMBER_FONT, color: Nocturne.text, fontSize: 40, lineHeight: 46, fontVariant: ['tabular-nums'] },
});
