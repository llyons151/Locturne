import { router, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, Share, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBackground } from '@/components/app-background';
import { PANEL_RADIUS, tabStripHeight } from '@/components/app-tabs';
import { PrimaryButton, TextButton } from '@/components/buttons';
import { FOCUS_MS, FOCUS_STEP_MS, focusIn } from '@/components/motion';
import { MOON_GONE, moonScale, moonSink, moonSinkForCentre, restingMoonDisc } from '@/components/night-sky';
import { PressScale } from '@/components/press-scale';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { play, preload } from '@/lib/sound';
import type { WakeMethod } from '@/lib/routine';
import Svg, { Path } from 'react-native-svg';

import { CTA_HEIGHT, DISPLAY_MAX_SCALE, DisplayFont, Gap, Nocturne, NUMBER_FONT, Space, Type } from '@/theme';

import { markPresented } from '../moons/moon-collection';
import { caughtShiny, markShinyPresented, setShinyOn } from '../moons/shiny-store';
import { MOONS } from '../moons/moon-data';
import { payoffMoon } from '../moons/payoff-moon';
import { previewMoon, setMoon, useWornMoon } from '../moons/moon-theme';
import type { MoonDef } from '../moons/moon-types';
import { MoonThumb } from '../moons/moon-thumb';
import { homeEntrance, REPLAY_START_MS } from '../home/entrance';
import { payoffTuning } from './payoff-tuning';
import { payoffBox, usePayoffLayout } from './payoff-layout';
import { askHomeLocPose, holdLocLines, markLocSaid, passLocPose, setLocAway } from '../home/loc';
import { LocBubble } from '../home/loc-bubble';
import { payoffLine } from '../home/loc-lines';
import { LOC_VIEW } from '../home/loc-rig';
import LocStage from '../home/loc-stage';
import { weekDays } from '../home/week';
import { homeWeekSpot } from '../home/week-spot';
import { WeekStrip } from '../home/week-strip';
import { clockParts, payoffKicker, payoffMoment, shareText } from './payoff';
import { ShareCard, type CardFacts } from './share-card';
import { FloorRipple } from './floor-ripple';
import { FX_FADE_MS, FX_TAPS, moonMove, nudgeScale, ShinyReveal } from './shiny-reveal';
import { LocClip, locClipExit, locClipSize, pickLocClip } from './loc-clip';
import { StampKicker, StampTime, stampWeek, useWeekSounds } from './payoff-stamp';
import { dayDelayMs } from '../home/week-reveal';

/** Everything the payoff shows. The route reads it from the stores, or the wake preview makes it up. */
export type PayoffFacts = {
  method: WakeMethod;
  /** When the morning was proven, and the routine's morning start, in minutes since midnight. */
  upAt: number;
  start: number;
  /** Mornings got up ever, this one included. */
  mornings: number;
  /** This morning's key (`LockState.morningKey`) and the mornings got up this week. */
  today: string;
  won: Set<string>;
  /** The earliest they got up this week, this morning included, in minutes since midnight. */
  earliest: number;
  /** Past mornings this week no night locked (`WeekDay.free`), as Home has them, so the two weeks match. */
  free: Set<string>;
  /** Home's key prefix for what Loc has said (`markLocSaid`), or null for made-up facts, which mark nothing. */
  sayKey: string | null;
  /** Moons this morning brought, not yet shown on a payoff, the ladder's first (features/moons). */
  newMoons: string[];
  /** The shiny this morning caught (features/moons/shiny.ts), not yet shown on a payoff, or null. */
  newShiny?: string | null;
  /** Which shiny reveal draft plays (shiny-reveal.tsx, 1..10); the wake preview's `fx`. */
  shinyFx?: number;
};

/** The new moon beside its name, under the headline; smaller on an SE. */

/** The line under the time on a shiny morning: what was caught and how long it took. */
function shinyKicker(moon: MoonDef, hunted: number | null | undefined): string {
  const took = hunted ? ` · ${hunted} morning${hunted === 1 ? '' : 's'} hunting` : '';
  return `Shiny ${moon.name}${took}`;
}

/** Loc's width as a share of the screen: Home's. */
const LOC_SHARE = 0.27;
/** Where Home rests its moon (`useMoonSink` on the Home tab). */
const HOME_SINK = 0;

// The entrance's timings (the rise, the page coming into focus a step at a time, Loc's line, the new
// moon's colours) are in payoff-tuning.ts, where the browser lab can change them and replay.

/**
 * Under this tall the page's gaps tighten and the time shrinks: an iPhone SE (667) and the Reel
 * frame's 9:16 box (764 on a 430-wide phone; user 2026-11-12). A 13 mini (812) is tall enough.
 */
const SHORT_SCREEN = 800;

/** Share's row under Done: its label with the button's own padding. */
const SHARE_ROW = 44;
/**
 * Room over Done, from the panel's edge; Share's row sits right under it. Done hugged the edge
 * with an empty band under Share (user, 2026-10-28: "the spacing just looks a little off").
 */
const STRIP_TOP = Space.xl;

/**
 * Done hands back to Home (user, 2026-10-27: "flawless"), one thing after another: the page
 * fades out; then everything moves back to where Home has it, together on one curve (the moon
 * sinks, the panel's edge and Loc drop to Home's strip); then this screen goes and Home's own
 * entrance fades its pieces in. Home is underneath all along, so nothing has to load.
 */
const OUT_MS = 320;
const SETTLE_AT_MS = 160;
/**
 * Slow, with a soft start and a long landing (user, 2026-10-28: the week "rushes into frame…
 * needs to feel buttery smooth"; was 720 ms on a symmetric ease-in-out).
 */
const SETTLE_MS = 1150;
const SETTLE = Easing.bezier(0.33, 0, 0.15, 1);
/** Last, the screen dissolves over Home (identical by then but for Loc's pose and the tabs). */
// Short: by now only the sky, Loc and the strip are left, and Home's pieces wait for it to go.
const DISSOLVE_MS = 220;
/**
 * His pose goes over to Home's Loc this long before the dissolve (`passLocPose`), so the trip
 * from one webview to the other is over and both show the same raccoon as it starts (user
 * 2026-10-28: he glitched back to Home's own pose).
 */
const PASS_LEAD_MS = 160;

/**
 * The risen moon, small, with the time inside (Bloom's day ring, user 2026-10-28): its diameter
 * as a share of the screen's width, at most this many points, and the room over it.
 */
const MOON_SHARE = 0.46;
const MOON_MAX = 190;
const MOON_GAP = Space.xl;
/** The smallest the risen moon gets on a short screen, with the time still reading under it. */
const MOON_MIN = 64;
/** In the Reel frame's box: the moon's top (clear of TikTok's top bar, ~43 points of a 430-wide Reel), and the gap over his head with no line to make room for. */
const REEL_MOON_TOP = 44;
const QUIET_ROOM = Space.l;

/** Home's week is its entrance's step 1 (entrance.ts): left in place for ours to land on. */
const HOME_WEEK_STEP = 1;
/**
 * Room over Loc's head for his speech bubble, between him and the week: two lines at most, words shrunk to
 * fit past that (user, 2026-11-11: it felt too big). One line cut the longer payoff lines off.
 */
const BUBBLE_ROOM = 72;
/** The bubble's extra height over his head, until the week is measured (user, 2026-11-11: "move this up just a lil"). */
const BUBBLE_LIFT = 10;
/** Room for one line of his bubble and no more (loc-bubble.tsx: its padding, tail gap and a line): here his line is always one line, as wide as the screen allows, shrinking to fit (user, 2026-11-12). */
const ONE_LINE = 52;
/** The gap under the capsule that `ONE_LINE` counts in (loc-bubble.tsx GAP). */
const BUBBLE_GAP = 8;
/** Where his bubble's tail points, as a share of his canvas's height up from its bottom: just over his head (loc.tsx). */
const BUBBLE_AT = 0.78;
/** From the moon starting up to the top of his yell (loc-yell.ts, Champion: rise 1050, peak 1500): when the card's picture of him is taken. */
const SNAP_MS = 450;

/** The panel's rounded corner, as AppBackground draws it: black outside a quarter circle. */
const CORNER = `M0,0 L0,${PANEL_RADIUS} L${PANEL_RADIUS},${PANEL_RADIUS} A${PANEL_RADIUS},${PANEL_RADIUS} 0 0 1 0,0 Z`;

/** Done without Apply: how long the new moon's colours take to blend back into the worn moon's. */
const BACK_FADE_MS = 900;

/** If his webview never yells (it failed to load), the moon rises anyway. */
const YELL_FALLBACK_MS = 7000;
/** His line's fade on Done. */
const SPEECH_OUT_MS = 160;
/** The drawn Loc's duck under the edge (loc-rig.ts, POP_DOWN) before the clip's Loc comes up. */
const DUCK_MS = 300;

/**
 * The morning payoff (docs/APP_RATING_2026-10-15.md, "Build the morning payoff"): the moment the
 * apps wake, made into one. Laid out like Home (user, 2026-10-27): the sky is a panel with
 * rounded bottom corners, Loc stands on its edge in front of the moon with room to roam, and the
 * black strip under him holds Done and Share where Home has its tabs. The moon starts out of
 * sight: he pops up, looks at the sky and yells, fist up, and at the yell the phone buzzes and the
 * moon rises behind him, all the way to the top, with the time you got up inside it; the
 * morning's count, this week's dots and the line sit low, over Loc (user, 2026-10-27). Smug and silent (no lines here:
 * user, 2026-10-15). Done goes back to Home. Opened once per morning by Home (`usePayoff`), and
 * from the wake preview with made-up facts.
 */
/**
 * `clip`: Loc is one of his clips (loc-clip.tsx; user, 2026-11-12) instead of the drawn rig's yell, which
 * `?loc=rig` brings back in the browser preview for comparing. `clipName` picks one (`?clip=`), else
 * it's random.
 */
export function PayoffScreen({
  facts,
  cut = false,
  fadeIn = false,
  clip = true,
  clipName,
  autoDoneMs = 0,
}: {
  facts: PayoffFacts;
  cut?: boolean;
  fadeIn?: boolean;
  clip?: boolean;
  clipName?: string;
  /** The browser lab's whole sequence: Done presses itself this long after the page has come in. 0: never. */
  autoDoneMs?: number;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const short = height < SHORT_SCREEN;
  // Nudges placed by hand in the payoff studio (payoff-layout.ts), one set for the whole screen, one
  // for the Reel frame's box.
  const nudge = usePayoffLayout(width, height);
  const { mornings, today, won, free, upAt, sayKey } = facts;
  // The sky is laid out over Home's tab strip, so the moon and the panel are Home's exactly; the
  // payoff's own strip is taller (Done, Share under it), drawn over the sky's foot as a black band
  // with the panel's corners, and drops to Home's on the way back (`drop`).
  const homeStrip = tabStripHeight(insets.bottom);
  // Share's row has its own air round the label, so the foot can give back some of the home bar's inset.
  // (user, 2026-10-28: too much space below Share).
  const foot = Math.max(insets.bottom - Space.l, Space.s);
  // The strip as worked out, and as nudged: the panel's edge moved up makes it taller.
  const baseStrip = STRIP_TOP + CTA_HEIGHT + Space.xs + SHARE_ROW + foot;
  const strip = Math.max(homeStrip, baseStrip - nudge.edgeY);
  const lift = Math.max(0, strip - homeStrip);
  // Loc's canvas runs the panel's full width, so he can wander along the edge.
  const locH = Math.round((width * LOC_SHARE * LOC_VIEW.height) / LOC_VIEW.width);
  // What the page and his bubble make room for: the clip's landed Loc stands much taller than the rig.
  const [which] = useState(() => pickLocClip(clipName));
  const clipSize = locClipSize(which, width);
  const figH = clip ? clipSize.h : locH;
  const headAt = clip ? clipSize.head : BUBBLE_AT;
  // His bubble sits halfway between the week's dots and his head, whatever the phone leaves between
  // them (user, 2026-11-11: it hugged the dots on one phone and his head on another).
  // The moon rises to the top and shrinks as it goes, into a small moon with the time inside;
  // under it the headline and the apps, then this week (Bloom's layout, user 2026-10-28).
  // Recording a Reel (the Reel frame's box; user 2026-11-12): he says nothing, so the room kept for his
  // line goes to the moon, which also starts lower, clear of TikTok's buttons along a Reel's top.
  const reel = payoffBox(width, height) === 'reel';
  const lineRoom = reel ? QUIET_ROOM : BUBBLE_LIFT + BUBBLE_ROOM;
  const baseMoonTop = insets.top + (reel ? REEL_MOON_TOP : short ? Space.s : MOON_GAP);
  // His head, up from the screen's foot (as worked out, before the studio's nudges).
  const baseHeadUp = baseStrip + Math.round(figH * headAt);
  // The moon gives way on a short screen (an SE, the Reel frame's 9:16 box: user 2026-11-12, the
  // time sat on the moon and his line on the week): it shrinks until the time, Apply and the week
  // (measured, `stackH`) fit between it and one line of his bubble over his head.
  const [stackH, setStackH] = useState<number | null>(null);
  // In the Reel's box the room decides alone: no line to share it with.
  const fullMoon = Math.round(Math.min(width * MOON_SHARE, MOON_MAX) * (short && !reel ? 0.7 : 1));
  const moonRoom =
    stackH === null ? fullMoon : height - baseHeadUp - lineRoom - stackH - Space.l - baseMoonTop;
  const baseMoonSize = Math.max(MOON_MIN, Math.min(fullMoon, Math.round(moonRoom)));
  const overflows = stackH !== null && moonRoom < MOON_MIN;
  // The page is laid out round the moon and the edge as worked out, so a nudge moves one piece alone.
  const belowTop = baseMoonTop + baseMoonSize + Space.l;
  const moonSize = Math.max(40, baseMoonSize + nudge.moonSize);
  const moonTop = baseMoonTop + nudge.moonY;
  // His head as nudged; and the sky between it and the week, the capsule centred in it.
  const headUp = strip + Math.round(figH * headAt);
  // The week is the stack's last piece, so its foot is the stack's: both read from the one layout,
  // so they never disagree (user, 2026-11-12: read apart, the bubble sat on the dots).
  // Worked out, not measured: the stack is centred in the room between the moon and his bubble's room
  // (hung from the moon when it overflows), and a browser's layout events miss a view only moving.
  const roomH = height - baseHeadUp - lineRoom - belowTop;
  const stackTop = stackH === null ? 0 : belowTop + (overflows ? 0 : Math.max(0, (roomH - stackH) / 2));
  const sky = stackH === null ? null : height - baseHeadUp - (stackTop + stackH);
  const bubbleLift = sky === null ? BUBBLE_LIFT : Math.max(0, Math.round((sky - ONE_LINE - BUBBLE_GAP) / 2));
  const sinkTo = moonSinkForCentre(width, height, homeStrip, moonTop + moonSize / 2);
  const scaleTo = moonSize / (restingMoonDisc(width, height).r * 2);
  // Where the yell sends the moon, read when he yells: kept in step after each render, not
  // written during it.
  const moonTo = useRef({ sink: sinkTo, scale: scaleTo });
  useEffect(() => {
    moonTo.current = { sink: sinkTo, scale: scaleTo };
  }, [sinkTo, scaleTo]);
  // The moon waits out of sight until Loc yells (loc-rig.ts, YELL): then the phone buzzes and it
  // rises behind him, and the page comes into focus as it nears the top.
  const [shown, setShown] = useState(false);
  // The moon's drag (NightSky's MoonDrag): comes in with the rise, goes as the moon settles back.
  const drag = useSharedValue(0);
  const yelled = useRef(false);
  // Tap him and he yells again (user, 2026-10-27: he shouldn't just sit there once it's over).
  // 0 until the strip has started up (the entrance below): then his first yell sends the moon up.
  // With reduced motion, straight away.
  const [yells, setYells] = useState(reduced ? 1 : 0);
  // Opening over Home, he carries on from Home's Loc's pose (`askHomeLocPose`), standing where Home's
  // stands until it comes, so the fade between them never shows a change of pose (user 2026-11-05).
  // Not when he's out of sight there (another tab), nor for `cut`, with no Home showing.
  const [carried, setCarried] = useState<{ nonce: number; pose: string } | null>(null);
  useEffect(() => {
    if (cut) return;
    askHomeLocPose((pose) => {
      try {
        if ((JSON.parse(pose) as { hidden?: boolean }).hidden) return;
      } catch {
        return;
      }
      setCarried({ nonce: 1, pose });
    });
  }, [cut]);
  // Bumped on the way back: his pose goes to Home's Loc (`passLocPose`).
  const [passes, setPasses] = useState(0);
  const leaving = useRef(false);
  // Done with the clip: his exit plays (loc-clip.tsx, `leaving`).
  const [goingBack, setGoingBack] = useState(false);
  const [ripples, setRipples] = useState(0);
  // The clip's Loc takes over from the drawn one out of sight: at the yell the drawn Loc (Home's, carried
  // over) ducks under the edge, and the clip's comes up from there into his jump (user, 2026-11-12: they
  // cut from one to the other in plain view).
  const [ducked, setDucked] = useState(false);
  useEffect(() => {
    if (yells !== 1) return;
    const t = setTimeout(() => setDucked(true), DUCK_MS);
    return () => clearTimeout(t);
  }, [yells]);
  const clipNonce = yells !== 1 || reduced || ducked ? yells : 0;
  // Home's entrance is played once on the way back, whichever comes first: the hand-back or
  // this screen unmounting (which must never leave Home's pieces hidden). A second play restarts it.
  const handedBack = useRef(false);
  const handBack = useCallback(() => {
    if (handedBack.current) return;
    handedBack.current = true;
    homeEntrance.play();
  }, []);
  const onTap = useCallback(() => {
    if (yelled.current && !leaving.current) setYells((n) => n + 1);
  }, []);
  // A picture of him at the top of his first yell, for the share card.
  const [snaps, setSnaps] = useState(0);
  const [locShot, setLocShot] = useState<string | null>(null);
  const onYell = useCallback(() => {
    // Done pressed before his first yell: the yell can still land (the strip's timer, his webview's
    // message, even after this screen has gone), and the shared moon would rise off Home's sky and
    // stay there (user, 2026-11-10: Done mid-animation left Home with no moon).
    if (leaving.current) return;
    haptic.done();
    if (yelled.current) return;
    yelled.current = true;
    // A new moon coming up: its own sound (lib/sound.ts).
    if (riseMoon && riseMoon.id !== worn.id) play('sparkle', 0.8);
    const to = moonTo.current;
    // The moon's rise behind him, all the way to the top: quick off the edge, a long settle. The
    // page comes into focus partway in, as the moon nears the top.
    const rise = { duration: payoffTuning.riseMs, easing: Easing.bezier(...payoffTuning.rise) };
    moonSink.set(reduced ? to.sink : withTiming(to.sink, rise));
    moonScale.set(reduced ? to.scale : withTiming(to.scale, rise));
    drag.set(reduced ? 1 : withTiming(1, rise));
    setTimeout(() => setShown(true), reduced ? 0 : payoffTuning.pageAtMs);
    // A shiny morning: the reveal once the moon has settled at the top.
    if (shinyMoon) setTimeout(reveal, reduced ? 0 : payoffTuning.riseMs + 300);
    setTimeout(() => setSnaps(1), SNAP_MS);
  }, [reduced, drag]);
  // Risen already and moved (the payoff studio's moon nudge): straight there.
  useEffect(() => {
    if (yelled.current && !leaving.current) {
      moonSink.set(sinkTo);
      moonScale.set(scaleTo);
    }
  }, [sinkTo, scaleTo]);
  // A moon this morning brought (user, 2026-11-01): shown here, worn with a tap or left for later.
  // Kept from the first render: once shown they're marked, and the route's next read would drop them.
  const [newMoons] = useState(facts.newMoons);
  const worn = useWornMoon();
  // The rare and the secret too: no tap to see, the moon coming up is the reveal (user, 2026-11-02).
  const { moon: newMoon, toWear } = payoffMoon({ newMoons, moons: MOONS, worn: worn.id });
  useEffect(() => {
    if (shown && sayKey !== null && newMoons.length) markPresented(newMoons);
  }, [shown, sayKey, newMoons]);
  // A shiny caught this morning (shiny.ts): it rises like a new moon (below), and once the page is in
  // it's yours and switched on. Not designed yet (user, 2026-11-23): the rise and one line, no effects.
  const [newShiny] = useState(facts.newShiny ?? null);
  const shinyMoon = newShiny ? (MOONS.find((m) => m.id === newShiny) ?? null) : null;
  // A shiny of a moon not worn (morning 6's Moonlight, everyone's: shiny.ts `FIRST_SHINY`): it rises plain like a
  // new moon, turns shiny, and Apply wears it. Done without Apply goes back to the worn moon.
  const shinyElsewhere = shinyMoon && !newMoon && shinyMoon.id !== worn.id ? shinyMoon : null;
  const riseMoon = newMoon ?? shinyElsewhere;
  const wearMoon = toWear ?? shinyElsewhere;
  // The reveal (shiny-reveal.tsx): once the plain moon has risen and settled, it turns shiny with the draft's
  // marks, the phone buzzes, and the line under the time names it. Then it's yours and switched on.
  const fx = facts.shinyFx ?? 1;
  const [revealed, setRevealed] = useState(false);
  const [revealPlay, setRevealPlay] = useState(0);
  const reveal = () => {
    if (!shinyMoon || leaving.current) return;
    const to = moonTo.current;
    const done = () => {
      setRevealed(true);
      setRevealPlay((n) => n + 1);
      haptic.done();
      play('sparkle');
      for (const ms of FX_TAPS[fx] ?? []) setTimeout(() => !leaving.current && haptic.tap(), ms);
      if (sayKey !== null) {
        markShinyPresented(shinyMoon.id);
        setShinyOn(shinyMoon.id, true);
      }
    };
    if (moonMove(fx) === 'dip' && !reduced) {
      // Back down below the edge, swapped while out of sight, and up again shiny.
      moonSink.set(withTiming(MOON_GONE, { duration: 480, easing: Easing.in(Easing.cubic) }));
      setTimeout(() => {
        if (leaving.current) return;
        previewMoon(shinyMoon.id, 0, true);
        moonSink.set(withTiming(to.sink, { duration: 1100, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
        setTimeout(done, 900);
      }, 500);
      return;
    }
    previewMoon(shinyMoon.id, reduced ? 0 : FX_FADE_MS[fx] ?? 500, true);
    if (moonMove(fx) === 'nudge' && !reduced) nudgeScale(moonScale, to.scale);
    done();
  };
  // The new moon rises (user, 2026-11-02: "when you unlock a new moon, the new moon should rise"): its
  // colours run in as the strip starts up (the entrance below), before he yells, so the moon that comes
  // up is the new one. Shown, not worn: Apply wears it, and Done without Apply goes back to the worn
  // moon. Rare and secret moons too. Home's sky is the same one, so both blend together.
  const firstShown = useRef(false);
  const showNewMoon = () => {
    if (firstShown.current || leaving.current) return;
    firstShown.current = true;
    if (riseMoon && riseMoon.id !== worn.id) previewMoon(riseMoon.id, reduced ? 0 : payoffTuning.moonFadeMs);
  };
  // Whatever happens, nothing stays on show once the payoff is gone.
  useEffect(() => () => previewMoon(null), []);
  // Applied here: the button stays, as "Applied", so the page doesn't jump.
  const [applied, setApplied] = useState(false);
  const wear = () => {
    if (!wearMoon) return;
    haptic.done();
    setMoon(wearMoon.id);
    setApplied(true);
  };
  // His line once the page is in (user, 2026-10-27: Loc's voice instead of a log line), said once:
  // Home won't say its wake-up line again after it.
  const [line] = useState(() => payoffMoment(mornings, Math.random));
  const [said, setSaid] = useState<string | null>(null);
  // Done: his line fades at once, by opacity, and is taken away once it has (user, 2026-11-11: it
  // stayed up through his exit on the phone, where it was left to the bubble's own exit).
  const speech = useSharedValue(1);
  const speechStyle = useAnimatedStyle(() => ({ opacity: speech.get() }));
  const hush = () => {
    speech.set(withTiming(0, { duration: SPEECH_OUT_MS, easing: Easing.out(Easing.quad) }));
    setTimeout(() => setSaid(null), SPEECH_OUT_MS + 20);
  };
  useEffect(() => {
    if (!shown) return;
    const up = setTimeout(() => {
      // Done already: nothing more to say; in a Reel, nothing at all.
      if (leaving.current || reel) return;
      setSaid(payoffLine(line));
      if (sayKey !== null) markLocSaid(`${sayKey}woke:${today}`);
    // Stays till Done (user, 2026-10-28: the band over him sat empty once it went).
    }, reduced ? 0 : payoffTuning.lineAtMs);
    return () => clearTimeout(up);
  }, [shown, reduced, line, sayKey, today, reel]);
  // Home's moon is the same one: it rises from where Home rests it, and goes back there (`HOME_SINK`)
  // on the way back. Never a value read here: on iOS a read right after a `.set()` can be stale.
  useEffect(() => {
    return () => {
      moonSink.set(HOME_SINK);
      moonScale.set(1);
      setLocAway(false);
      // Never leave Home's pieces hidden, however this screen goes.
      if (leaving.current) handBack();
    };
  }, [onYell, handBack]);
  const days = weekDays(today, won, free);
  // The week pops in a day at a time (payoff-stamp.tsx, week-reveal.ts), with a pop for each day won.
  const weekReveal = stampWeek(shown);
  useWeekSounds(shown, days.map((d, i) => ({ ms: dayDelayMs(weekReveal, days, i), won: d.done, today: d.today })));
  const up = clockParts(upAt);
  // The page, faded out as a whole on the way back; the sky, the strip and Loc stay. Then the
  // strip's edge and Loc drop to Home's strip.
  const page = useSharedValue(1);
  const pageStyle = useAnimatedStyle(() => ({ opacity: page.get() }));
  // Opens dropped to Home's strip, so it's Home's sky, strip and Loc with nothing on them: fading in
  // over Home reads as Home's pieces fading out, as a tab switch does (user 2026-11-05).
  const drop = useSharedValue(reduced ? 0 : lift);
  const dropStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drop.get() }] }));
  // Done and Share fade in as the strip rises under them, and out as it drops.
  const actionsStyle = useAnimatedStyle(() => ({ opacity: lift > 0 ? 1 - drop.get() / lift : 1 }));
  // `fadeIn`: the browser lab, where the stack's own fade over Home doesn't play, fades in here instead.
  const screen = useSharedValue(fadeIn && !reduced ? 0 : 1);
  const screenStyle = useAnimatedStyle(() => ({ opacity: screen.get() }));
  // The entrance, one thing after another (user 2026-11-05: "all fluid in motion, not just cutting"):
  // this screen fades in over Home (the stack's fade; none for `cut`), then the strip rises with Done
  // fading in, and as it starts the sky turns to the new moon's colours; then he yells and the moon
  // comes up (`onYell`). Read once, as it opens.
  useEffect(() => {
    const t = payoffTuning;
    if (reduced) {
      showNewMoon();
      return;
    }
    if (fadeIn) screen.set(withTiming(1, { duration: t.screenFadeMs, easing: Easing.inOut(Easing.quad) }));
    const bandAt = (cut ? 0 : t.screenFadeMs) + t.bandDelayMs;
    drop.set(withDelay(bandAt, withTiming(0, { duration: t.bandMs, easing: Easing.bezier(...t.band) })));
    preload('thud', 'tick', 'pop', 'sparkle');
    const timers = [
      setTimeout(showNewMoon, bandAt),
      setTimeout(() => setYells(1), bandAt + t.yellAtMs),
      // If his webview never yells (it failed to load), the moon rises anyway.
      setTimeout(onYell, bandAt + t.yellAtMs + YELL_FALLBACK_MS),
    ];
    return () => timers.forEach(clearTimeout);
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // On Done the week doesn't fade: it flies up onto Home's (week-spot.ts), on the moon's curve.
  const weekRef = useRef<View>(null);
  const flyX = useSharedValue(0);
  const flyY = useSharedValue(0);
  const weekOut = useSharedValue(1);
  const weekOutStyle = useAnimatedStyle(() => ({ opacity: weekOut.get() }));
  const flyStyle = useAnimatedStyle(() => ({ transform: [{ translateX: flyX.get() }, { translateY: flyY.get() }] }));
  const navigation = useNavigation();
  /** Back to Home; `then` runs once it's there. */
  const close = (then?: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    // Out on the edge (the clip, once he's jumped), he looks up at the moon; it starts to fall, and he
    // jumps down behind the edge as it comes (user, 2026-11-12). Home's Loc stays down under this
    // screen and comes up once it's gone.
    const out = clip && yelled.current && !reduced;
    const exit = locClipExit(which);
    if (out) {
      setGoingBack(true);
      setTimeout(() => setRipples((n) => n + 1), exit.rippleMs);
      setLocAway(true);
    }
    const settleAt = out ? exit.moonMs : SETTLE_AT_MS;
    hush();
    // Home's week stays put for ours to land on; with nowhere to land, it all fades as before.
    const spot = homeWeekSpot();
    homeEntrance.hide(spot ? [HOME_WEEK_STEP] : []);
    if (!spot) weekOut.set(withTiming(0, { duration: OUT_MS, easing: Easing.out(Easing.cubic) }));
    const back = () => {
      // Already dissolved: the stack's own fade would only be a pause.
      navigation.setOptions({ animation: 'none' });
      if (router.canGoBack()) router.back();
      else router.replace('/');
    };
    // Left without Apply: the worn moon comes back (below).
    const backToWorn = firstShown.current && riseMoon !== null && riseMoon.id !== worn.id && !applied;
    if (reduced) {
      if (backToWorn) previewMoon(null);
      moonSink.set(HOME_SINK);
      moonScale.set(1);
      drag.set(0);
      drop.set(lift);
      back();
      handBack();
      then?.();
      return;
    }
    page.set(withTiming(0, { duration: OUT_MS, easing: Easing.out(Easing.cubic) }));
    // Gone before the moon is back on Home, which has none.
    drag.set(withTiming(0, { duration: settleAt + SETTLE_MS / 2, easing: Easing.out(Easing.cubic) }));
    const settle = { duration: SETTLE_MS, easing: SETTLE };
    // Left without Apply, the moon settles as it would have and its colours run back into the worn
    // moon's as it goes: sky, moon and halo together (user, 2026-11-02: it "glitches into the old moon").
    if (backToWorn) previewMoon(null, BACK_FADE_MS);
    moonSink.set(withDelay(settleAt, withTiming(HOME_SINK, settle)));
    moonScale.set(withDelay(settleAt, withTiming(1, settle)));
    drop.set(withDelay(settleAt, withTiming(lift, settle)));
    weekRef.current?.measureInWindow((x, y) => {
      if (!spot) return;
      flyX.set(withDelay(settleAt, withTiming(spot.x - x, settle)));
      flyY.set(withDelay(settleAt, withTiming(spot.y - y, settle)));
    });
    // Then away over Home, as Home's pieces start coming into focus.
    const settled = out ? Math.max(settleAt + SETTLE_MS, exit.ms) : settleAt + SETTLE_MS;
    // Home's Loc keeps anything he'd say until its six pieces are in focus.
    const gone = settled + DISSOLVE_MS + 30;
    holdLocLines(gone + REPLAY_START_MS + 5 * FOCUS_STEP_MS + FOCUS_MS);
    setTimeout(() => setPasses((n) => n + 1), Math.max(0, settled - PASS_LEAD_MS));
    screen.set(withDelay(settled, withTiming(0, { duration: DISSOLVE_MS, easing: Easing.inOut(Easing.quad) })));
    // Home's pieces come in once this screen has gone, not under it: closing it is heavy work,
    // and the entrance started first stalled halfway, then played again from unmounting, so it
    // faded in, stopped, and faded in again (user, 2026-10-28).
    setTimeout(() => {
      back();
      setLocAway(false);
      requestAnimationFrame(handBack);
      if (then) setTimeout(then, REPLAY_START_MS);
    }, gone);
  };
  const closeNow = useRef(close);
  useEffect(() => {
    closeNow.current = close;
  });
  useEffect(() => {
    if (!autoDoneMs || !shown) return;
    const t = setTimeout(() => closeNow.current(), autoDoneMs);
    return () => clearTimeout(t);
  }, [autoDoneMs, shown]);
  // Share sends the card: the screen as a picture (share-card.tsx), with the line as its caption.
  const [cards, setCards] = useState(0);
  const card: CardFacts = {
    // The moon this payoff rose: the new one, or the one worn.
    moon: riseMoon ?? worn,
    value: up.value,
    unit: up.unit,
    kicker: payoffKicker(mornings),
    days,
  };
  const share = () => {
    haptic.tap();
    setCards((n) => n + 1);
  };
  const onCard = useCallback(
    async (uri: string) => {
      const message = shareText(mornings, upAt);
      if (Platform.OS === 'web') {
        // The browser preview: save the picture, so it can be looked at.
        const a = document.createElement('a');
        a.href = uri;
        a.download = `locturne-${today}.png`;
        a.click();
        return;
      }
      try {
        // iOS's own snapshot, already a file: straight into the share sheet.
        await Share.share({ url: uri.startsWith('file:') ? uri : `file://${uri}`, message });
      } catch {
        // No picture to send: the line on its own still goes.
        Share.share({ message }).catch(() => {});
      }
    },
    [mornings, upAt, today],
  );
  const dom = useMemo(
    () => ({
      style: { width, height: locH, backgroundColor: 'transparent' },
      scrollEnabled: false,
      bounces: false,
      contentInsetAdjustmentBehavior: 'never' as const,
    }),
    [width, locH],
  );

  return (
    // Dissolved over Home at the end of the way back (`screen`).
    <Animated.View style={[styles.screen, screenStyle]}>
    {/* Its own corners ride the band below: the background's would sit across Done. */}
    <AppBackground panel strip={homeStrip} corners={false} drag={drag}>
      {/* The shiny reveal's marks, over the risen moon (shiny-reveal.tsx). */}
      {shinyMoon ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <ShinyReveal fx={fx} cx={width / 2} cy={moonTop + moonSize / 2} r={moonSize / 2} play={revealPlay} />
        </View>
      ) : null}
      {/* Everything here fades on Done (`pageStyle`) but the week, which flies up onto Home's. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Under the moon: the time (user, 2026-11-02, in the headline's place), then this week. */}
      {/* Centred in the sky between the moon and Loc's line (user, 2026-10-28: too high, too close to the moon). */}
      <View
        style={[
          styles.below,
          { top: belowTop, bottom: baseHeadUp + lineRoom },
          // Taller than the room left (the moon at its smallest): hung from the moon, never pushed up into it.
          overflows && styles.belowTop,
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.stack} pointerEvents="box-none" onLayout={(e) => setStackH(Math.round(e.nativeEvent.layout.height))}>
        <Animated.View style={pageStyle}>
        {/* The time, where the headline was: the moon stays bare at the top, its drag under it (user, 2026-11-02). */}
        {/* Stamped down as the page comes in (payoff-stamp.tsx; user 2026-11-28 picked "Stamp"). */}
        <View testID="payoff-time" style={[styles.time, moved(nudge.timeY)]} pointerEvents="none" accessible accessibilityRole="header" accessibilityLabel={`Up at ${up.value} ${up.unit}, ${payoffKicker(mornings)}`}>
          <StampTime
            shown={shown}
            value={up.value}
            unit={up.unit}
            rowStyle={styles.timeRow}
            valueStyle={[styles.timeValue, short && styles.timeValueShort]}
            unitStyle={styles.timeUnit}
          />
          <StampKicker
            shown={shown}
            text={shinyMoon && revealed ? shinyKicker(shinyMoon, sayKey === null ? null : caughtShiny(shinyMoon.id)?.hunted) : payoffKicker(mornings)}
            mornings={mornings}
            style={styles.kicker}
          />
        </View>
        {/* The new moon's Apply pill, where its card used to be (user, 2026-11-02). A surprise taps open here first. */}
        {riseMoon ? (
          <In shown={shown} step={1} testID="payoff-apply" style={[styles.apply, short && styles.applyShort, moved(nudge.applyY)]}>
            <ApplyPill moon={riseMoon} applied={applied || worn.id === riseMoon.id} onPress={wear} />
          </In>
        ) : null}
        </Animated.View>
        <In
          shown
          step={-1}
          testID="payoff-week"
          style={[styles.week, short && styles.weekShort, moved(nudge.weekY)]}
        >
          {/* An SE has no room for both the new moon and the label. */}
          {short && riseMoon ? null : <Animated.Text style={[styles.weekLabel, pageStyle, !shown && styles.unseen]}>This week</Animated.Text>}
          {/* Home's week dots, the mist ones on iPhone (week-strip.ios.tsx; user, 2026-10-28). */}
          <Animated.View ref={weekRef} style={[flyStyle, weekOutStyle]}>
            <WeekStrip days={days} reduced={reduced} reveal={weekReveal} />
          </Animated.View>
        </In>
        </View>
      </View>
      </View>

      {/* The payoff's strip, over the foot of the sky: its top edge is the panel's edge here. */}
      {/* The floor taking him as he plops into it on Done. */}
      <Animated.View style={[styles.ripple, { bottom: strip - 1 }, dropStyle]} pointerEvents="none">
        <FloorRipple width={width} x={width / 2} nonce={ripples} />
      </Animated.View>
      <Animated.View style={[styles.band, { top: height - strip - PANEL_RADIUS }, dropStyle]} pointerEvents="box-none">
        <View style={styles.corners} pointerEvents="none">
          <Svg width={PANEL_RADIUS} height={PANEL_RADIUS}>
            <Path d={CORNER} fill="#000000" />
          </Svg>
          <Svg width={PANEL_RADIUS} height={PANEL_RADIUS} style={styles.mirrored}>
            <Path d={CORNER} fill="#000000" />
          </Svg>
        </View>
        <View style={styles.strip}>
          <Animated.View style={[{ height: strip, paddingBottom: foot }, pageStyle]}>
            <Animated.View testID="payoff-done" style={[styles.actions, moved(nudge.doneY), actionsStyle]}>
              {/* Done and Share only; a new moon is applied under the week (user, 2026-11-02: no Your moons here). */}
              <PrimaryButton label="Done" onPress={() => close()} />
              <View style={styles.links}>
                <TextButton label="Share" onPress={share} />
              </View>
            </Animated.View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Where the risen moon and the panel's edge are, unseen: the payoff studio finds them by these. */}
      <View testID="payoff-moon" style={[styles.marker, { top: moonTop, height: moonSize, left: (width - moonSize) / 2, width: moonSize }]} pointerEvents="none" />
      <View testID="payoff-edge" style={[styles.marker, { top: height - strip, height: 0, left: 0, right: 0 }]} pointerEvents="none" />

      {/* On the panel's edge, as on Home; one point past it so no hairline of sky shows under him. */}
      <Animated.View
        style={[styles.loc, { height: figH, bottom: strip - 1 }, dropStyle]}
        accessible
        accessibilityLabel="Loc, the raccoon"
      >
        <View style={[styles.rig, { height: locH }]}>
          <LocStage
            mood="smug"
            share={LOC_SHARE}
            // With the clip he only waits here, then ducks out of sight for good at the yell.
            present={!clip || yells === 0}
            quick={clip}
            standing={!cut}
            take={carried}
            yellNonce={clip ? 0 : yells}
            onYell={onYell}
            onTap={onTap}
            snapNonce={clip ? 0 : snaps}
            onSnap={setLocShot}
            passNonce={clip ? 0 : passes}
            onPass={passLocPose}
            dom={dom}
          />
        </View>
        {clip ? <LocClip name={which} width={width} nonce={clipNonce} leaving={goingBack} onYell={onYell} onTap={onTap} /> : null}
      </Animated.View>
      {said ? (
        <Animated.View testID="payoff-bubble" style={[styles.speech, { bottom: headUp + bubbleLift - nudge.bubbleY }, speechStyle]} pointerEvents="box-none">
          <LocBubble line={said} room={ONE_LINE} wide={width - 32} onDismiss={() => setSaid(null)} />
        </Animated.View>
      ) : null}
      {cards > 0 ? (
        <ShareCard facts={card} loc={locShot} nonce={cards} onCard={onCard} />
      ) : null}
    </AppBackground>
    </Animated.View>
  );
}

const CHECK = { ios: 'checkmark', android: 'check', web: 'check' } as SymbolViewProps['name'];

/**
 * Apply for the new moon (user, 2026-11-02): a pill like Home's screen-time one, the moon as its icon,
 * "Apply" in bold and the moon's name in grey ("Apply Dawn Moon"); "Applied" with a check once worn.
 */
function ApplyPill({ moon, applied, onPress }: { moon: MoonDef; applied: boolean; onPress: () => void }) {
  return (
    <PressScale
      onPress={onPress}
      disabled={applied}
      accessibilityRole="button"
      accessibilityLabel={applied ? `Applied ${moon.name}` : `Apply ${moon.name}`}
      accessibilityState={{ disabled: applied }}
      style={styles.applyPill}
    >
      {applied ? <SymbolView name={CHECK} size={14} weight="bold" tintColor={Nocturne.text} /> : <MoonThumb moon={moon} size={20} round />}
      <Text style={styles.applyValue}>{applied ? 'Applied' : 'Apply'}</Text>
      <Text style={styles.applyLabel} numberOfLines={1}>{moon.name}</Text>
    </PressScale>
  );
}

/**
 * A piece of the page, laid out from the start but unseen until the moon is nearly up, then
 * coming into focus out of a blur in its turn: onboarding's `focus` (components/motion.tsx).
 */
function In({
  shown,
  step,
  style,
  children,
  ...rest
}: PropsWithChildren<{ shown: boolean; step: number; style?: StyleProp<ViewStyle> } & Omit<React.ComponentProps<typeof View>, 'style'>>) {
  const reduced = useReducedMotion();
  // A negative step: shown at once, its pieces bring themselves in (the week, payoff-stamp.tsx).
  const enter = shown && !reduced && step >= 0;
  return (
    <Animated.View
      {...rest}
      pointerEvents={shown ? 'auto' : 'none'}
      style={[style, { opacity: shown ? 1 : 0 }, enter && focusIn(step * payoffTuning.stepMs)]}
    >
      {children}
    </Animated.View>
  );
}

/** A piece nudged up or down (payoff-layout.ts). */
const moved = (y: number): ViewStyle | null => (y ? { transform: [{ translateY: y }] } : null);

const styles = StyleSheet.create({
  screen: { flex: 1 },
  marker: { position: 'absolute' },
  stack: { alignSelf: 'stretch', alignItems: 'center' },
  // "Morning 12", under the time (user, 2026-10-27). Near-white: the label grey is lost on the moon's drag.
  kicker: { ...Type.label, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.86)', textAlign: 'center', marginTop: Space.xs },
  loc: { position: 'absolute', left: 0, right: 0 },
  rig: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  // Black under the panel, as under Home's; Done sits where the tabs would.
  // The payoff's strip: black, reaching past the screen's foot so it stays covered as it drops.
  band: { position: 'absolute', left: 0, right: 0, bottom: -400 },
  ripple: { position: 'absolute', left: 0, right: 0, height: 0 },
  corners: { height: PANEL_RADIUS, flexDirection: 'row', justifyContent: 'space-between' },
  mirrored: { transform: [{ scaleX: -1 }] },
  strip: { flex: 1, backgroundColor: '#000000', paddingTop: STRIP_TOP, paddingHorizontal: Gap.gutter },
  time: { alignItems: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  timeValue: { ...NUMBER_FONT, fontSize: 64, lineHeight: 70, letterSpacing: -1.6, color: Nocturne.text, fontVariant: ['tabular-nums'] },
  // Smaller on a short screen, so it keeps clear of the moon over it (user, 2026-11-12: it touched the moon on an SE).
  timeValueShort: { fontSize: 42, lineHeight: 46, letterSpacing: -1 },
  timeUnit: { ...DisplayFont, fontSize: 24, color: 'rgba(255,255,255,0.86)' },
  speech: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  belowTop: { justifyContent: 'flex-start' },
  below: { position: 'absolute', left: Gap.gutter, right: Gap.gutter, alignItems: 'center', justifyContent: 'center' },
  // Full width between the gutters, as Home's, so the dots land on Home's exactly.
  // Closer to the time over it (user, 2026-11-12: "move this up a little"; was xxxl).
  week: { alignSelf: 'stretch', marginTop: Space.xl, gap: Space.m },
  weekShort: { marginTop: Space.xl, gap: Space.s },
  // An SE with Apply under the week: no room to spare over Loc's line.
  // Bloom's "THIS WEEK" over the dots.
  weekLabel: { ...Type.label, textAlign: 'center' },
  actions: { gap: Space.xs, alignItems: 'stretch' },
  // The new moon's Apply, a glass pill under the week.
  apply: { alignSelf: 'center', marginTop: Space.l },
  applyShort: { marginTop: Space.s },
  unseen: { opacity: 0 },
  // Home's screen-time pill (home-top.tsx), a touch taller to tap, with a hairline edge.
  applyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Nocturne.edge,
  },
  applyValue: { ...Type.secondary, fontWeight: '700', color: Nocturne.text },
  applyLabel: { ...Type.secondary, color: Nocturne.text2 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: Space.xxl },
  // Under the headline, centred: the new moon, its name and a note.
});
