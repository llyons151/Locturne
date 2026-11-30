import { BlockedAppsView, BlockWonView, isBlockedAppsViewAvailable, isBlockWonViewAvailable } from 'blocked-apps';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppTile } from '@/components/app-icons';
import { PrimaryButton } from '@/components/buttons';
import { FOCUS_STEP_MS, MotionPage, Reveal } from '@/components/motion';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { Gap, NUMBER_FONT, Space, Type } from '@/theme';

import { BLOCK_WON_IN_MS, blockLength, blockTimes, blockWonTuning, type BlockWin } from './block-won';

/*
 * The Block now victory (user 2026-11-30, Block glow lab take 3 "Wake-up", with the length where
 * "They're up." was). On iPhone it's drawn natively, glow and all (blocked-apps
 * ios/BlockWonModule.swift): black covers Home completely, then a blue liquid glow climbs the
 * screen's edges, then "Blocked for", the length, the apps that slept waking one by one, the
 * times and Done come in, one after another. Done fades it all back into the black, then the
 * black lifts off Home. Nothing plays over anything else.
 *
 * Elsewhere (the browser preview, a build made before the native view) the same order plays
 * here in React, without the glow.
 */

const KICKER = 'Blocked for';

export function BlockWonScreen({ win, onDone }: { win: BlockWin; onDone: () => void }) {
  const length = blockLength(win.end - win.start);
  const times = blockTimes(win);
  // Read once, as it opens: the dev knobs apply from the next play.
  const [tuning] = useState(() => ({ ...blockWonTuning }));

  if (isBlockWonViewAvailable) {
    return (
      <BlockWonView
        style={StyleSheet.absoluteFill}
        selectionId={win.list}
        kicker={KICKER}
        length={length}
        times={times}
        doneLabel="Done"
        speed={tuning.speed}
        haptics={tuning.sounds}
        onDone={onDone}
      />
    );
  }
  return <FallbackScreen win={win} length={length} times={times} speed={tuning.speed} haptics={tuning.sounds} onDone={onDone} />;
}

/** The made-up apps the browser preview shows. */
const PREVIEW_ICONS = ['Instagram', 'TikTok', 'YouTube', 'X'];
const ICON = 32;

function FallbackScreen({
  win,
  length,
  times,
  speed,
  haptics,
  onDone,
}: {
  win: BlockWin;
  length: string;
  times: string;
  speed: number;
  haptics: boolean;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const k = 1 / speed;
  const coverMs = BLOCK_WON_IN_MS * k;
  // Black first: Home is gone before a single word comes in.
  const cover = useSharedValue(reduced ? 1 : 0);
  const shown = useSharedValue(1);
  const leaving = useRef(false);

  useEffect(() => {
    if (!reduced) cover.set(withTiming(1, { duration: coverMs, easing: Easing.inOut(Easing.cubic) }));
    if (!haptics) return;
    const t = setTimeout(haptic.done, reduced ? 0 : coverMs + 300 * k);
    return () => clearTimeout(t);
  }, [cover, coverMs, haptics, k, reduced]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.get() }));
  const shownStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  const done = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduced) return onDone();
    // The words go into the black, then the black lifts off Home.
    const outMs = 400 * k;
    const uncoverAt = 450 * k;
    const uncoverMs = 550 * k;
    shown.set(withTiming(0, { duration: outMs, easing: Easing.out(Easing.cubic) }));
    cover.set(withDelay(uncoverAt, withTiming(0, { duration: uncoverMs, easing: Easing.inOut(Easing.cubic) })));
    setTimeout(onDone, uncoverAt + uncoverMs);
  };

  const live = Platform.OS === 'ios' && isBlockedAppsViewAvailable;
  const previews = PREVIEW_ICONS.slice(0, win.list === 'block' && win.picks > 0 ? Math.min(4, win.picks) : 4);
  const offset = reduced ? 0 : coverMs + 200 * k;

  return (
    <Animated.View style={[styles.screen, coverStyle]}>
      <Animated.View style={[styles.fill, shownStyle, { paddingBottom: Math.max(insets.bottom, Space.l) + Space.s }]}>
        <View style={[styles.column, { paddingTop: height * 0.27 }]}>
          <MotionPage motion="focus" offset={offset}>
            <Reveal>
              <Text style={styles.kicker} maxFontSizeMultiplier={1.3}>
                {KICKER}
              </Text>
            </Reveal>
            <Reveal>
              <Text style={styles.length} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>
                {length}
              </Text>
            </Reveal>
            <Reveal style={styles.apps}>
              {live ? (
                <BlockedAppsView selectionId={win.list} iconsOnly style={{ width: 3 * ICON + 2 * Space.xs, height: ICON, transform: [{ scale: 1.5 }] }} />
              ) : (
                previews.map((name) => <AppTile key={name} name={name} size={52} />)
              )}
            </Reveal>
            <Reveal>
              <Text style={styles.times} maxFontSizeMultiplier={1.3}>
                {times}
              </Text>
            </Reveal>
          </MotionPage>
        </View>
        <View style={styles.foot}>
          <Reveal rise delay={reduced ? 0 : offset + 5 * FOCUS_STEP_MS}>
            <PrimaryButton label="Done" onPress={done} />
          </Reveal>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' },
  fill: { flex: 1 },
  column: { flex: 1, paddingHorizontal: Gap.gutter },
  kicker: { ...Type.body, fontWeight: '600', color: 'rgba(255, 255, 255, 0.7)', textAlign: 'center' },
  length: {
    ...NUMBER_FONT,
    fontWeight: '700',
    fontSize: 88,
    lineHeight: 96,
    letterSpacing: -3,
    color: '#fff',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginTop: Space.xs,
  },
  apps: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginTop: Space.xl, minHeight: 52, alignItems: 'center' },
  times: { fontSize: 15, lineHeight: 20, color: 'rgba(255, 255, 255, 0.5)', textAlign: 'center', marginTop: Space.xl, fontVariant: ['tabular-nums'] },
  foot: { paddingHorizontal: Space.xl },
});
