import { Host, Text } from '@expo/ui/swift-ui';
import { animation, Animation, contentTransition, font, foregroundStyle, monospacedDigit } from '@expo/ui/swift-ui/modifiers';

import { Nocturne } from '@/theme';

/**
 * The running nap's time left ("1:19:59"), rolling each digit down as it changes: SwiftUI's
 * numeric text counting down, as Home's countdown does. Keyed on the seconds, so every tick rolls.
 */
export function NapCountdown({ text, seconds }: { text: string; seconds: number }) {
  return (
    <Host matchContents colorScheme="dark">
      <Text
        modifiers={[
          font({ size: 40, weight: 'bold' }),
          monospacedDigit(),
          foregroundStyle(Nocturne.text),
          contentTransition('numericText', { countsDown: true }),
          animation(Animation.spring({ duration: 0.5, bounce: 0 }), seconds),
        ]}
      >
        {text}
      </Text>
    </Host>
  );
}
