import { Circle, HStack, Image, RNHostView, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityLabel,
  animation,
  Animation,
  font,
  foregroundStyle,
  frame,
  offset,
  opacity,
  scaleEffect,
  strokeBorder,
  type ModifierConfig,
} from '@expo/ui/swift-ui/modifiers';

import { Nocturne, Space } from '@/theme';

import { isMistDotViewAvailable, MistDotView } from '../../../modules/mist-dot';
import { DEFAULT_MOON, useMoon } from '../moons/moon-theme';
import { dayLabel, type WeekDay } from './week';
import { dayDelayMs, type WeekReveal } from './week-reveal';

const DOT = 32;

/**
 * The week's day dots in SwiftUI, for inside a `Host`: Home's top (home-content.ios.tsx) and,
 * through week-strip.ios.tsx, the morning payoff. iOS only; nothing on web imports this.
 */
export function WeekDots({ days, reduced, modifiers, reveal }: { days: WeekDay[]; reduced: boolean; modifiers?: ModifierConfig[]; reveal?: WeekReveal }) {
  // The mist takes the worn moon's colours, as the Sleep orb does; Moonlight keeps the mist's own tuned blues.
  const moon = useMoon();
  // Never undefined: a prop that goes missing isn't sent to the native view, so switching back to
  // Moonlight left the last moon's mist in the dots (user, 2026-11-02). An empty list is Moonlight.
  const mist: string[] = moon.id === DEFAULT_MOON.id ? [] : [...moon.orb];
  return (
    <HStack modifiers={modifiers}>
      {days.flatMap((day, i) => [
        ...(i ? [<Spacer key={`gap-${day.key}`} />] : []),
        <VStack key={day.key} spacing={Space.s} modifiers={[accessibilityElement('ignore'), accessibilityLabel(dayLabel(day)), ...revealModifiers(reveal, days, i)]}>
          <Text
            modifiers={[
              font({ size: 13, weight: day.today ? 'semibold' : 'regular' }),
              foregroundStyle(day.today ? Nocturne.text : Nocturne.text3),
            ]}
          >
            {day.letter}
          </Text>
          <ZStack modifiers={[frame({ width: DOT, height: DOT }), opacity(day.future ? 0.4 : 1)]}>
            {day.done && isMistDotViewAvailable ? (
              // A won day holds a little of the moon's mist, which sloshes as the phone moves.
              <RNHostView matchContents>
                <MistDotView paused={reduced} colors={mist} style={{ width: DOT, height: DOT }} />
              </RNHostView>
            ) : null}
            {day.done && !isMistDotViewAvailable ? (
              <Circle modifiers={[foregroundStyle(Nocturne.text)]} />
            ) : (
              <Circle
                modifiers={[
                  foregroundStyle('clear'),
                  strokeBorder({
                    content: day.today ? Nocturne.text : Nocturne.edge,
                    style: { lineWidth: day.today ? 2 : 1.5 },
                    shape: 'circle',
                  }),
                ]}
              />
            )}
            {day.done && !isMistDotViewAvailable ? <Image systemName="checkmark" color={Nocturne.bg} modifiers={[font({ size: 12, weight: 'bold' })]} /> : null}
          </ZStack>
        </VStack>,
      ])}
    </HStack>
  );
}

/** A revealed week (week-reveal.ts): each day hidden until `shown`, then in its turn, as SwiftUI animates it. */
function revealModifiers(reveal: WeekReveal | undefined, days: WeekDay[], i: number): ModifierConfig[] {
  if (!reveal) return [];
  const on = reveal.shown;
  const delay = dayDelayMs(reveal, days, i) / 1000;
  const today = days[i].today;
  const curve =
    reveal.kind === 'pop' || reveal.kind === 'drop' || (reveal.kind === 'flip' && today)
      ? Animation.spring({ duration: 0.45, bounce: today ? 0.45 : 0.25 })
      : Animation.easeOut({ duration: reveal.kind === 'fade' ? 0.42 : 0.24 });
  const look: ModifierConfig[] =
    reveal.kind === 'flip'
      ? [scaleEffect({ x: on ? 1 : 0.01, y: 1 })]
      : reveal.kind === 'pop'
        ? [scaleEffect(on ? 1 : 0.3)]
        : reveal.kind === 'drop'
          ? [offset({ y: on ? 0 : -36 })]
          : [];
  return [...look, opacity(on ? 1 : 0), animation(curve.delay(delay), on)];
}
