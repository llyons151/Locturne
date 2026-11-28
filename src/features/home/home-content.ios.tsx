import {
  Button,
  Capsule,
  Host,
  HStack,
  Image,
  RNHostView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityElement,
  accessibilityHint,
  accessibilityLabel,
  Animation,
  animation,
  background,
  blur,
  buttonStyle,
  contentShape,
  contentTransition,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  multilineTextAlignment,
  monospacedDigit,
  offset,
  onAppear,
  onGeometryChange,
  onTapGesture,
  opacity,
  padding,
  shapes,
  type ModifierConfig,
  id as identity,
} from '@expo/ui/swift-ui/modifiers';
import { useState, type ComponentProps } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { HOME_RISE_MS } from '@/components/night-sky';
import { SearchingOrb } from '@/components/thinking-orb';
import { getAccess } from '@/lib/screen-time';
import { CTA_HEIGHT, Nocturne, Space } from '@/theme';
import { isScreenTimeReportAvailable, ScreenTimeReport } from '../../../modules/screen-time-report';

import { HIDE_FADE_MS, keptPiece, REPLAY_START_MS, REPLAY_STEP_MS, useReplay } from './entrance';
import { setHomeWeekSpot } from './week-spot';
import type { HomeContentProps } from './home-content';
import { actionWeight, topLevel } from './home-look';
import { SWAP_IN, SWAP_OUT, useHeroSwap } from './hero-swap';
import { useStreakPill } from './streak-pill';
import { weekDays } from './week';
import { WeekDots } from './week-dots-native';

type SymbolName = NonNullable<ComponentProps<typeof Image>['systemName']>;

const PILL = 'rgba(255,255,255,0.08)';
const BUTTON = 'rgba(255,255,255,0.10)';
/** The morning meter's track, as wide as the body text it sits over. */
const TRACK = 240;

/** Seconds. Everything starts once the moon is about a third of the way up. */
const START = (HOME_RISE_MS * 0.35) / 1000;
/** The one movement, and the moment every piece is fully in. */
const TOTAL = 0.9;
/** Each piece starts clearing this much after the one above it, and all finish together. */
const STAGGER = 0.06;
/** How far the column rises, and how blurred each piece starts, in points. */
const RISE = 18;
const BLUR = 8;
/**
 * Played again when the morning payoff hands back (entrance.ts `homeEntrance`): onboarding's
 * `focus` (components/motion.tsx), each piece clearing out of the blur where it stands, a step
 * apart, top to bottom, on a critically damped spring about as long as its 1.4 s ease-out.
 */
const REPLAY_S = 1.4;
/** The streak pill's flip: digits, words and width together, no bounce. */
const FLIP_S = 0.45;

/**
 * Home's content in SwiftUI (@expo/ui), so iOS draws and animates all of it: the type,
 * symbols and circles at full resolution, and the entrance on SwiftUI's own springs.
 *
 * The entrance, once when Home mounts: the middle (moon, headline, line and button) rises as
 * one block on a single critically damped spring. The top (mornings, screen time and the week)
 * only fades in where it sits, never moving (user's ask, October 8, 2026). Each piece comes
 * into focus, top to bottom (opacity and a small blur clearing), on the same spring, and every
 * one finishes on the frame the movement stops. Reduce Motion keeps a plain fade.
 */
export function HomeContent(props: HomeContentProps) {
  'use no memo';
  const { mornings, streak, today, won, free, revision } = props;
  const pill = useStreakPill(streak, mornings);
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(false);
  // The payoff hides the pieces while it covers Home, then plays them in again.
  // The moons page fades them out instead (`fade`), in SwiftUI like the rest (user, 2026-11-01).
  const { hidden, nonce, keep, fade } = useReplay();
  const on = shown && !hidden;
  // A change of state (Screen Time turned on, bedtime starting) fades the middle out and brings
  // the new one in a line at a time (`line`).
  const { content, visible } = useHeroSwap(props, props.catchingUp);
  const { hero, heroKey, meter, icon, searching, action, alt, look, keepTop } = content;
  const weight = actionWeight(look, action);
  // Dim at night, gone for a problem (`topLevel`), unless that problem keeps it.
  const top = topLevel(look, keepTop);
  // Held still while catching up after the background, so the digits change without rolling
  // from hours-old numbers.
  const rollKey = props.catchingUp ? -1 : heroKey;
  // What the middle is showing (not its numbers). When it changes (the place's morning turned
  // into the walk), every piece but the number is a new view: the old one fades where it was and
  // the new one fades in where it goes, rather than sliding across with the number's morph (user
  // 2026-10-28). The number keeps its identity, so it still rolls into place. Not the button's
  // label: Check in turning to Checking… mustn't refade the page.
  const piece = identity(`${icon?.ios ?? ''}|${meter?.unit ?? ''}|${meter?.caption ?? ''}|${meter?.progress !== undefined}|${look}`);
  const [usageIn, setUsageIn] = useState(false);

  /** Piece `step`: opacity and blur, ending with everything else; on a replay, one step apart. */
  const enter = (step: number, level = 1): ModifierConfig[] => {
    // Left alone by the payoff's hand-back: its own copy flew onto this one (week-spot.ts).
    if (keptPiece(keep, step) && (hidden || nonce)) return [opacity(shown ? level : 0), blur(0)];
    const d = step * STAGGER;
    const curve = hidden
      ? fade
        ? Animation.easeIn({ duration: HIDE_FADE_MS / 1000 })
        : Animation.linear({ duration: 0 })
      : nonce
        ? Animation.spring({ duration: REPLAY_S, bounce: 0 }).delay((REPLAY_START_MS + step * REPLAY_STEP_MS) / 1000)
        : Animation.spring({ duration: TOTAL - d, bounce: 0 }).delay(START + d);
    return [opacity(on ? level : 0), blur(on || reduced ? 0 : BLUR), animation(curve, on)];
  };

  // A change of state: every line goes at once, then the new ones come in a line at a time, top to
  // bottom, onboarding's `focus` (components/motion.tsx, user 2026-11-28). Numbered in the order
  // they're drawn.
  let lines = 0;
  const line = (): ModifierConfig[] => {
    const step = lines++;
    return [
      opacity(visible ? 1 : 0),
      blur(visible || reduced ? 0 : BLUR),
      animation(
        visible
          ? Animation.spring({ duration: REPLAY_S, bounce: 0 }).delay((step * REPLAY_STEP_MS) / 1000)
          : Animation.easeIn({ duration: SWAP_OUT }),
        visible,
      ),
    ];
  };

  const days = weekDays(today, won, free);
  // The pill stays at night too, dim with the rest of the top (user 2026-11-11). Without the report
  // (no access yet), Home draws a stand-in rather than leaving the corner empty (user 2026-11-05).
  const showUsage = isScreenTimeReportAvailable && getAccess() === 'approved';
  // Ready to fade the pill in again if Screen Time goes off and comes back.
  if (!showUsage && usageIn) setUsageIn(false);

  return (
    // The screen already pads for the island (home-screen.tsx); left to itself SwiftUI added it again
    // wherever the window's inset was wrong, as in the Reel frame (user 2026-11-12).
    <Host style={{ flex: 1 }} colorScheme="dark" ignoreSafeArea="container">
      <VStack
        spacing={0}
        modifiers={[
          // Starts when SwiftUI puts the view on screen, not when React mounts it.
          onAppear(() => setShown(true)),
        ]}
      >
        {top ? (
          <VStack spacing={0}>
            <HStack modifiers={enter(0, top)}>
              {/* The streak; a tap flips it to every morning ever (streak-pill.ts). The digits roll, the
                  words morph through a blur and the capsule follows their width, all on one spring. */}
              <HStack
                spacing={6}
                modifiers={[
                  padding({ horizontal: 14 }),
                  frame({ minHeight: 36 }),
                  background(PILL, shapes.capsule()),
                  contentShape(shapes.capsule()),
                  onTapGesture(pill.flip),
                  animation(Animation.spring({ duration: FLIP_S, bounce: 0 }), pill.total),
                  accessibilityElement('ignore'),
                  accessibilityLabel(pill.a11y),
                  ...(pill.hint ? [accessibilityHint(pill.hint), accessibilityAddTraits(['isButton' as const])] : []),
                ]}
              >
                <Image systemName="sunrise.fill" size={14} color={Nocturne.text} />
                <Text
                  modifiers={[
                    font({ textStyle: 'callout', weight: 'heavy' }),
                    monospacedDigit(),
                    foregroundStyle(Nocturne.text),
                    contentTransition('numericText', { countsDown: !pill.total }),
                  ]}
                >
                  {String(pill.value)}
                </Text>
                <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(Nocturne.text2), contentTransition('numericText')]}>
                  {pill.label}
                </Text>
              </HStack>
              <Spacer />
              {showUsage ? (
                // Fades in when Screen Time is turned on, rather than popping in.
                <ZStack
                  modifiers={[
                    opacity(usageIn ? 1 : 0),
                    animation(Animation.easeInOut({ duration: SWAP_IN }), usageIn),
                    onAppear(() => setUsageIn(true)),
                  ]}
                >
                  <RNHostView matchContents>
                    {/* Drawn by Apple's report extension, the only place usage may be read. */}
                    <ScreenTimeReport pill days={1} revision={revision} style={{ width: 200, height: 36 }} />
                  </RNHostView>
                </ZStack>
              ) : (
                <HStack
                  spacing={6}
                  modifiers={[
                    padding({ horizontal: 14 }),
                    frame({ minHeight: 36 }),
                    background(PILL, shapes.capsule()),
                    accessibilityElement('ignore'),
                    accessibilityLabel('No screen time yet'),
                  ]}
                >
                  <Image systemName="hourglass" size={14} color={Nocturne.text} />
                  <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(Nocturne.text2)]}>No screen time yet</Text>
                </HStack>
              )}
            </HStack>
    
            <WeekDots
              days={days}
              reduced={reduced}
              // First, so it reports the dots' own frame inside the padding: where the payoff's week lands.
              modifiers={[onGeometryChange(setHomeWeekSpot), padding({ top: Space.xl }), ...enter(1, top)]}
            />
          </VStack>
        ) : null}

        <Spacer />

        <VStack
          spacing={Space.m}
          modifiers={[
            // Only the middle rises; the top above it stays put.
            offset({ y: shown || reduced ? 0 : RISE }),
            animation(Animation.spring({ duration: TOTAL, bounce: 0 }).delay(START), shown),
          ]}
        >
          {searching ? (
            <ZStack modifiers={[frame({ width: 20, height: 20 }), piece, ...enter(2), ...line()]}>
              <RNHostView matchContents>
                <SearchingOrb />
              </RNHostView>
            </ZStack>
          ) : look === 'problem' ? (
            <Image systemName="exclamationmark.circle" size={30} color={Nocturne.text} modifiers={[piece, ...enter(2), ...line()]} />
          ) : (
            <Image systemName={(icon?.ios ?? 'moon.fill') as SymbolName} size={18} color={Nocturne.text2} modifiers={[piece, ...enter(2), ...line()]} />
          )}
          {meter ? (
            // The morning's live count in place of the headline, rolling as it climbs.
            <VStack
              spacing={Space.xs}
              modifiers={[accessibilityElement('ignore'), accessibilityLabel(hero.title), accessibilityAddTraits(['isHeader']), ...enter(3)]}
            >
              {meter.kicker ? (
                // Type.label: small capitals, grey.
                <Text modifiers={[font({ size: 12, weight: 'semibold' }), kerning(1.4), foregroundStyle(Nocturne.text2), ...line()]}>
                  {meter.kicker.toUpperCase()}
                </Text>
              ) : null}
              <HStack alignment="firstTextBaseline" spacing={6} modifiers={line()}>
                <Text
                  modifiers={[
                    font({ size: 64, weight: 'light' }),
                    monospacedDigit(),
                    foregroundStyle(Nocturne.text),
                    contentTransition('numericText', { countsDown: !!meter.countsDown }),
                    animation(Animation.spring({ duration: 0.5, bounce: 0 }), rollKey),
                  ]}
                >
                  {meter.value}
                </Text>
                {meter.unit ? (
                  <Text modifiers={[font({ size: 28, weight: 'light' }), foregroundStyle(Nocturne.text2), piece]}>{meter.unit}</Text>
                ) : null}
              </HStack>
              {meter.caption ? (
                <Text modifiers={[font({ textStyle: 'body' }), foregroundStyle(Nocturne.text2), piece, ...line()]}>{meter.caption}</Text>
              ) : null}
              {meter.progress !== undefined ? (
                <ZStack alignment="leading" modifiers={[frame({ width: TRACK, height: 6 }), padding({ top: Space.s }), piece, ...line()]}>
                  <Capsule modifiers={[foregroundStyle(Nocturne.progressTrack)]} />
                  <Capsule
                    modifiers={[
                      foregroundStyle(Nocturne.text),
                      frame({ width: TRACK * Math.min(1, Math.max(0, meter.progress)) }),
                      animation(Animation.spring({ duration: 0.5, bounce: 0 }), meter.progress),
                    ]}
                  />
                </ZStack>
              ) : null}
            </VStack>
          ) : (
            <Text
              modifiers={[
                font({ size: 38, weight: 'light' }),
                foregroundStyle(Nocturne.text),
                multilineTextAlignment('center'),
                accessibilityAddTraits(['isHeader']),
                // The countdown rolls its digits as the minutes change. Only a headline with digits:
                // on a plain one ("Go touch grass") the roll key flipping after the launch catch-up
                // replayed the transition, and the headline blurred in half a second after the rest.
                ...(/\d/.test(hero.title)
                  ? [contentTransition('numericText', { countsDown: true }), animation(Animation.spring({ duration: 0.5, bounce: 0 }), rollKey)]
                  : []),
                ...enter(3),
                ...line(),
              ]}
            >
              {hero.title}
            </Text>
          )}
          <Text
            modifiers={[
              font({ textStyle: 'body' }),
              foregroundStyle(Nocturne.text2),
              multilineTextAlignment('center'),
              frame({ maxWidth: 320 }),
              piece,
              ...enter(4),
              ...line(),
            ]}
          >
            {hero.body}
          </Text>
          {hero.aside ? (
            // Loc's line, apart from the fact, smaller and dimmer.
            <Text
              modifiers={[
                font({ textStyle: 'subheadline' }),
                foregroundStyle(Nocturne.text3),
                multilineTextAlignment('center'),
                frame({ maxWidth: 300 }),
                accessibilityLabel(`Loc: ${hero.aside}`),
                piece,
                ...enter(4),
                ...line(),
              ]}
            >
              {hero.aside}
            </Text>
          ) : null}
          {!action ? null : weight === 'primary' ? (
            // The screen's one white button, as wide as the column (buttons.tsx's PrimaryButton).
            <Button
              onPress={action.busy ? () => {} : action.onPress}
              modifiers={[buttonStyle('plain'), padding({ top: Space.s }), piece, ...enter(5), ...line()]}
            >
              {action.busy ? (
                // Apple's sheet takes a second: the orb and faded words say the tap was taken (buttons.tsx's `busy`).
                <HStack
                  spacing={Space.s}
                  modifiers={[
                    frame({ maxWidth: 10_000, minHeight: CTA_HEIGHT }),
                    background(Nocturne.cta, shapes.capsule()),
                    accessibilityElement('ignore'),
                    accessibilityLabel(action.busy),
                  ]}
                >
                  <ZStack modifiers={[frame({ width: 20, height: 20 })]}>
                    <RNHostView matchContents>
                      <SearchingOrb color={Nocturne.onCta} onLight />
                    </RNHostView>
                  </ZStack>
                  <Text modifiers={[font({ size: 17, weight: 'semibold' }), foregroundStyle(Nocturne.onCta), opacity(0.55), lineLimit(1)]}>
                    {action.busy}
                  </Text>
                </HStack>
              ) : (
                <Text
                  modifiers={[
                    font({ size: 17, weight: 'semibold' }),
                    foregroundStyle(Nocturne.onCta),
                    lineLimit(1),
                    frame({ maxWidth: 10_000, minHeight: CTA_HEIGHT }),
                    background(Nocturne.cta, shapes.capsule()),
                  ]}
                >
                  {action.label}
                </Text>
              )}
            </Button>
          ) : (
            <Button
              onPress={action.onPress}
              modifiers={[buttonStyle('plain'), padding({ top: Space.s }), piece, ...enter(5), ...line()]}
            >
              <HStack spacing={6} modifiers={[padding({ vertical: 10, horizontal: 20 }), background(BUTTON, shapes.capsule())]}>
                {action.icon ? (
                  <Image systemName={action.icon.ios as SymbolName} color={Nocturne.text} modifiers={[font({ size: 13, weight: 'semibold' })]} />
                ) : null}
                <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), foregroundStyle(Nocturne.text)]}>
                  {action.label}
                </Text>
                {action.opens ? (
                  <Image systemName="chevron.right" color={Nocturne.text2} modifiers={[font({ size: 11, weight: 'semibold' })]} />
                ) : null}
              </HStack>
            </Button>
          )}
          {alt ? (
            <Button onPress={alt.onPress} modifiers={[buttonStyle('plain'), piece, ...enter(5), ...line()]}>
              <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(Nocturne.text2), padding({ vertical: Space.xs })]}>
                {alt.label}
              </Text>
            </Button>
          ) : null}
        </VStack>

        <Spacer />
      </VStack>
    </Host>
  );
}
