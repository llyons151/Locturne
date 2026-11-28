import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { OnSky, PrimaryButton, TextButton } from '@/components/buttons';
import { FOCUS_STEP_MS, MotionPage, Reveal } from '@/components/motion';
import { AppBackground } from '@/components/app-background';
import { tabStripHeight } from '@/components/app-tabs';
import { MOON_PADS, MoonFace, moonScale, moonSink, moonSinkForCentre, moonSize, restingMoonDisc, SkyPicture } from '@/components/night-sky';
import { PressScale } from '@/components/press-scale';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { play, preload } from '@/lib/sound';
import { CTA_HEIGHT, DISPLAY_MAX_SCALE, Gap, Nocturne, NUMBER_FONT, Space, Type } from '@/theme';

import { useWornMoon } from '../moons/moon-theme';
import type { MoonDef } from '../moons/moon-types';
import { BLOCK_WON_IN_MS, blockLength, blockWonTuning, blockLine, blockStamp, type BlockWin } from './block-won';

/*
 * The Block now victory (Block Now Lab V4 "Story card", picked 2026-11-28): the block's length,
 * huge, under the moon, what slept, when it started and ended, and Share to Stories, since the
 * screen already is the 9:16 post. Drawn on Home's own sky and panel, so its moon IS Home's moon:
 * it rises from where it rests on Home, glow and all, shrinking into place up top (the shared
 * `moonSink`/`moonScale`, as the morning payoff raises it; user 2026-11-28). The length stamps
 * down, then every other line comes into focus one after another, as onboarding's text does
 * (components/motion.tsx). Done sets the moon back down on Home's edge and hands back.
 */

/**
 * The way in, played here rather than by the router (whose fade the web build skips): the page
 * dissolves in over Home on the identical sky, so only Home's words, Loc and tabs melt away.
 */
const RISE = Easing.bezier(0.33, 0, 0.2, 1);
const SET = Easing.bezier(0.65, 0, 0.35, 1);

/**
 * Every timing, in ms, at the speed and rise set in Developer → Block victory (`blockWonTuning`):
 * the moon rises from Home's edge once Home's words are mostly gone, the length stamps as it
 * settles, the lines follow. Done: the words go, the moon sets back down on Home's edge, then the
 * page hands back to Home.
 */
function timings() {
  const k = 1 / blockWonTuning.speed;
  const moonAt = 520 * k;
  const moonMs = blockWonTuning.moonMs * k;
  const stampAt = moonAt + moonMs * 0.68;
  const stampMs = 560 * k;
  return {
    inMs: BLOCK_WON_IN_MS * k,
    moonAt,
    moonMs,
    stampAt,
    stampMs,
    linesAt: stampAt + 420 * k,
    wordsOutMs: 320 * k,
    setAt: 120 * k,
    setMs: 1000 * k,
    handBackMs: 280 * k,
  };
}

/** Home's resting moon. */
const HOME_SINK = 0;

const ease = Easing.bezier(0.22, 1, 0.36, 1);

export function BlockWonScreen({ win, onDone }: { win: BlockWin; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const moon = useWornMoon();
  // Read once, as it opens: the dev knobs apply from the next play.
  const [T] = useState(timings);
  const [sounds] = useState(() => blockWonTuning.sounds);
  const disc = moonSize(width) * blockWonTuning.moonSize;
  // Home's tab strip under the panel: the same sky, the same moon edge.
  const strip = tabStripHeight(insets.bottom);
  const moonTop = insets.top + Space.xxxl;
  // Where the moon ends up: centred in the room left for it above the length, at the victory's size.
  const sinkTo = moonSinkForCentre(width, height, strip, moonTop + disc / 2);
  const scaleTo = disc / (restingMoonDisc(width, height).r * 2);

  const length = blockLength(win.end - win.start);
  const line = blockLine(win);

  const stamp = useSharedValue(reduced ? 1 : 0);
  const page = useSharedValue(reduced ? 1 : 0);
  const words = useSharedValue(1);
  // Where the moon goes, read when it goes: kept in step after each render, not written during it.
  const moonTo = useRef({ sink: sinkTo, scale: scaleTo });
  useEffect(() => {
    moonTo.current = { sink: sinkTo, scale: scaleTo };
  }, [sinkTo, scaleTo]);
  const leaving = useRef(false);
  useEffect(() => {
    if (sounds) preload('chime', 'thud');
    const to = moonTo.current;
    if (reduced) {
      moonSink.set(to.sink);
      moonScale.set(to.scale);
    } else {
      page.set(withTiming(1, { duration: T.inMs, easing: Easing.inOut(Easing.cubic) }));
      const rise = { duration: T.moonMs, easing: RISE };
      moonSink.set(withDelay(T.moonAt, withTiming(to.sink, rise)));
      moonScale.set(withDelay(T.moonAt, withTiming(to.scale, rise)));
      stamp.set(withDelay(T.stampAt, withTiming(1, { duration: T.stampMs, easing: ease })));
    }
    // The apps are awake: the chime as it opens, the thud as the length lands.
    if (sounds) {
      play('chime');
      haptic.done();
    }
    const t = setTimeout(() => {
      if (!sounds) return;
      play('thud', 0.7);
      haptic.thud();
    }, reduced ? 0 : T.stampAt + T.stampMs * 0.45);
    return () => {
      clearTimeout(t);
      // Home's moon is the same one: however this screen goes, it's back on Home's edge.
      moonSink.set(HOME_SINK);
      moonScale.set(1);
    };
  }, [reduced, stamp, page, T, sounds]);
  const stampStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, stamp.get() * 1.6),
    transform: [{ scale: 1.18 - 0.18 * stamp.get() }],
  }));
  const pageStyle = useAnimatedStyle(() => ({ opacity: page.get() }));
  const wordsStyle = useAnimatedStyle(() => ({ opacity: words.get() }));

  const done = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduced) {
      moonSink.set(HOME_SINK);
      moonScale.set(1);
      onDone();
      return;
    }
    // The words go, the moon sets back down where Home keeps it, then the page (now just Home's
    // sky, as Home has it) dissolves, and Home's own words come up through it.
    words.set(withTiming(0, { duration: T.wordsOutMs, easing: Easing.out(Easing.cubic) }));
    const set = { duration: T.setMs, easing: SET };
    moonSink.set(withDelay(T.setAt, withTiming(HOME_SINK, set)));
    moonScale.set(withDelay(T.setAt, withTiming(1, set)));
    const handAt = T.setAt + T.setMs * 0.92;
    page.set(withDelay(handAt, withTiming(0, { duration: T.handBackMs, easing: Easing.inOut(Easing.cubic) })));
    setTimeout(onDone, handAt + T.handBackMs);
  };

  // Share: the card (`BlockCard`) captured as a picture. Stories takes the picture alone; the
  // round button sends it with a line, for messages.
  const [ask, setAsk] = useState<{ n: number; withText: boolean }>({ n: 0, withText: false });
  const message = `Phone down for ${length}. Every app asleep, the whole time. locturne.com`;
  const onCard = useCallback(
    async (uri: string, withText: boolean) => {
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = uri;
        a.download = 'locturne-block.png';
        a.click();
        return;
      }
      const url = uri.startsWith('file:') ? uri : `file://${uri}`;
      try {
        await Share.share(withText ? { url, message } : { url });
      } catch {
        Share.share({ message }).catch(() => {});
      }
    },
    [message],
  );

  return (
    <Animated.View style={[styles.screen, pageStyle]}>
      <AppBackground panel strip={strip}>
        <Animated.View style={[styles.fill, wordsStyle]} pointerEvents="box-none">
          <View style={[styles.column, { paddingTop: moonTop, bottom: strip }]}>
            {/* The moon's room: the sky's own moon rises into it. */}
            <View style={{ width: disc, height: disc }} />
            <Animated.View style={[styles.lengthWrap, stampStyle]}>
              <Text style={styles.length} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>
                {length}
              </Text>
            </Animated.View>
            {/* Everything but the length comes into focus one line at a time. */}
            <View style={styles.rest}>
              <MotionPage motion="focus" offset={reduced ? 0 : T.linesAt}>
                <View style={styles.lines}>
                  <Reveal>
                    <Text style={styles.line} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
                      {line}
                    </Text>
                  </Reveal>
                  <Reveal style={styles.times}>
                    <Stamp label="Started" value={blockStamp(win.start)} />
                    <View style={styles.rule} />
                    <Stamp label="Ended" value={blockStamp(win.end)} />
                  </Reveal>
                </View>
                <View style={styles.spacer} />
                <Reveal rise style={styles.shareRow}>
                  <PressScale
                    onPress={() => {
                      haptic.tap();
                      setAsk((a) => ({ n: a.n + 1, withText: true }));
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Share"
                    style={styles.round}
                  >
                    <SymbolView name="square.and.arrow.up" size={20} weight="semibold" tintColor={Nocturne.onCta} fallback={<ShareGlyph />} />
                  </PressScale>
                  <PrimaryButton flex label="Share to Stories" onPress={() => setAsk((a) => ({ n: a.n + 1, withText: false }))} />
                </Reveal>
              </MotionPage>
            </View>
          </View>
          {/* Done, in the black strip where Home's tab buttons sit, under the share buttons. */}
          <View style={[styles.doneSpot, { top: height - strip + DONE_TOP, height: DONE_ROW }]}>
            <Reveal rise delay={reduced ? 0 : T.linesAt + 3 * FOCUS_STEP_MS}>
              <DoneLink onPress={done} />
            </Reveal>
          </View>
        </Animated.View>
      </AppBackground>
      <BlockCard moon={moon} length={length} line={line} win={win} ask={ask} onCard={onCard} />
    </Animated.View>
  );
}

/** Home's tab buttons' row in the strip (app-tabs.tsx STRIP_TOP, BUTTON): Done sits on it. */
const DONE_TOP = 14;
const DONE_ROW = 52;

function Stamp({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stamp}>
      <Text style={styles.stampLabel} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
      <Text style={styles.stampValue} maxFontSizeMultiplier={1.2}>
        {value}
      </Text>
    </View>
  );
}

/** Done, in white under the buttons (secondary actions sit below the main one). */
function DoneLink({ onPress }: { onPress: () => void }) {
  return (
    <View style={styles.done}>
      <OnSky.Provider value>
        <TextButton label="Done" onPress={onPress} />
      </OnSky.Provider>
    </View>
  );
}

/** The share arrow drawn by hand where SF Symbols don't exist (the browser preview). */
function ShareGlyph() {
  return (
    <View style={styles.glyph}>
      <View style={styles.glyphStem} />
      <View style={styles.glyphHead} />
      <View style={styles.glyphTray} />
    </View>
  );
}

/*
 * The story: the victory as a 9:16 picture, laid out off screen at phone size and captured at
 * 1080 x 1920, with the name at the foot instead of the buttons.
 */
const CARD_W = 360;
const CARD_H = 640;

function BlockCard({
  moon,
  length,
  line,
  win,
  ask,
  onCard,
}: {
  moon: MoonDef;
  length: string;
  line: string;
  win: BlockWin;
  ask: { n: number; withText: boolean };
  onCard: (uri: string, withText: boolean) => void;
}) {
  const card = useRef<View>(null);
  const latest = useRef(onCard);
  useEffect(() => {
    latest.current = onCard;
  });
  useEffect(() => {
    if (!ask.n) return;
    let live = true;
    // A beat for the pictures to decode before the snapshot.
    const t = setTimeout(() => {
      captureRef(card, { format: 'png', width: 1080, height: 1920, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' })
        .then((uri) => live && latest.current(uri, ask.withText))
        .catch((error) => {
          if (__DEV__) console.warn('block card', error);
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ask]);

  const disc = 168;
  const frost = disc * MOON_PADS.frost * moon.scale;
  return (
    <View style={styles.offstage} pointerEvents="none">
      <View ref={card} collapsable={false} style={styles.card}>
        <SkyPicture moon={moon} />
        <View style={[styles.cardColumn]}>
          <View style={{ width: disc, height: disc }}>
            <View style={[styles.frost, { width: frost, height: frost, left: (disc - frost) / 2, top: (disc - frost) / 2 }]}>
              <MoonFace moon={moon} box={frost} still />
            </View>
          </View>
          <Text style={[styles.length, styles.cardLength]} maxFontSizeMultiplier={1}>
            {length}
          </Text>
          <Text style={[styles.line, styles.cardLine]} maxFontSizeMultiplier={1}>
            {line}
          </Text>
          <View style={[styles.times, styles.cardTimes]}>
            <Stamp label="Started" value={blockStamp(win.start)} />
            <View style={styles.rule} />
            <Stamp label="Ended" value={blockStamp(win.end)} />
          </View>
          <View style={styles.spacer} />
          <Text style={styles.cardName} maxFontSizeMultiplier={1}>
            Locturne
          </Text>
          <Text style={styles.cardUrl} maxFontSizeMultiplier={1}>
            locturne.com
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: Nocturne.bg, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  column: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingHorizontal: Gap.gutter, paddingBottom: Space.xl },
  doneSpot: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  frost: { position: 'absolute' },
  lengthWrap: { marginTop: Space.xxl, alignSelf: 'stretch', alignItems: 'center' },
  length: { ...NUMBER_FONT, fontWeight: '800', fontSize: 76, lineHeight: 84, letterSpacing: -2, color: Nocturne.text, fontVariant: ['tabular-nums'] },
  lines: { alignSelf: 'stretch', alignItems: 'center', gap: Space.xxl, marginTop: Space.s },
  line: { ...Type.body, fontWeight: '500', color: Nocturne.text, textAlign: 'center', paddingHorizontal: Space.l },
  times: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'center', gap: Space.xl },
  rule: { width: StyleSheet.hairlineWidth * 2, backgroundColor: 'rgba(255, 255, 255, 0.25)' },
  stamp: { alignItems: 'center', gap: 3, minWidth: 110 },
  stampLabel: { ...Type.label, fontSize: 11, color: 'rgba(255, 255, 255, 0.62)' },
  stampValue: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: Nocturne.text },
  spacer: { flex: 1 },
  rest: { flex: 1, alignSelf: 'stretch' },
  foot: { alignSelf: 'stretch', gap: Space.s },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: Space.m },
  // The round share button: white, as the pill beside it, the same height.
  round: { width: CTA_HEIGHT, height: CTA_HEIGHT, borderRadius: CTA_HEIGHT / 2, backgroundColor: Nocturne.cta, alignItems: 'center', justifyContent: 'center' },
  done: { alignItems: 'center' },
  glyph: { width: 18, height: 20, alignItems: 'center' },
  glyphStem: { position: 'absolute', top: 1, width: 2, height: 12, borderRadius: 1, backgroundColor: Nocturne.onCta },
  glyphHead: {
    position: 'absolute',
    top: 1,
    width: 8,
    height: 8,
    borderLeftWidth: 2,
    borderTopWidth: 2,
    borderColor: Nocturne.onCta,
    transform: [{ rotate: '45deg' }],
  },
  glyphTray: {
    position: 'absolute',
    bottom: 0,
    width: 18,
    height: 11,
    borderWidth: 2,
    borderTopWidth: 0,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    borderColor: Nocturne.onCta,
  },
  offstage: { position: 'absolute', top: 0, left: 10_000, width: CARD_W, height: CARD_H },
  card: { width: CARD_W, height: CARD_H, backgroundColor: Nocturne.bg, overflow: 'hidden' },
  cardColumn: { flex: 1, alignItems: 'center', paddingTop: 64, paddingBottom: 34, paddingHorizontal: Space.xl },
  cardLength: { marginTop: Space.xl, fontSize: 68, lineHeight: 76 },
  cardLine: { marginTop: Space.s },
  cardTimes: { marginTop: Space.xl },
  cardName: { fontSize: 17, fontWeight: '700', color: Nocturne.text, letterSpacing: 0.2 },
  cardUrl: { ...Type.legal, fontSize: 11, color: 'rgba(255, 255, 255, 0.5)', marginTop: 2 },
});
