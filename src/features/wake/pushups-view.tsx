import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { SymbolView } from 'expo-symbols';

import { PrimaryButton, TextButton } from '@/components/buttons';
import { sym } from '@/components/grouped-list';
import { CountText } from '@/components/count-text';
import { Text } from '@/components/text';
import { Wordmark } from '@/components/wordmark';
import * as haptic from '@/lib/haptics';
import { play } from '@/lib/sound';
import { markOutOfBedNow } from '@/lib/alarm/controller';
import { benchLine, danceLine, pullupsLine, pushupsLine, spokenRep } from '@/lib/wake/lines';
import { DANCE } from '@/lib/wake/dance';
import { sceneFor } from '@/lib/wake/pose-demo';
import { TURN_DEG, type PhoneHint, type PhoneTurn } from '@/lib/wake/phone-hint';
import { frontRule, isTimed, repProgress, rulesFor, standsUp, type Exercise, type Hint, type Miss, type PoseFrame, type PushupsSession, type PushupsStatus } from '@/lib/wake/pushups';
import { getRepsDone } from '@/lib/wake/pushups-done';
import { CTA_HEIGHT, Gap, Nocturne, Space, Type } from '@/theme';

import { hush, isPoseCameraAvailable, PoseCameraView, say, tracesItself, type PoseCameraError } from '../../../modules/pose-camera';
import { LocBubble } from '../home/loc-bubble';
import { CameraBar } from './dance-timer';
import { LOC_VIEW, type LocMood } from '../home/loc-rig';
import LocStage from '../home/loc-stage';
import { FAST_TIMEOUT_MS, PREVIEW_PHONES, type PushupsPreview } from '../dev/wake-lab/pushups-preview';
import { useCameraAccess, type CameraAccess } from './camera-access';
import { DemoCamera } from './demo-camera';
import { Body, Voice } from './parts';
import { PoseOverlay } from './pose-overlay';
import { usePhone } from './use-phone-hint';
import { usePushups } from './use-pushups';

/** Loc's width in points, both ways up; his canvas is the screen's width, as on Home. */
const LOC_PT = 78;
/** About how long he takes to run in under the covers and pop up (loc-rig ARRIVE), before his first line. */
const ARRIVE_MS = 1_300;
/** His bubble's tail, as a share of his canvas's height up from its bottom: just over his head. */
const BUBBLE_AT = 0.78;
/** LocBubble's `room` for exactly one line (its padding, one line and the gap under it). */
const BUBBLE_ONE_LINE = 52;
/** The black ledge he stands on, holding the meter, above the home bar; sideways, thinner. */
const LEDGE = Space.l + 6;
const LEDGE_SIDE = Space.l + 6 + Space.m;
/** The ledge's extra room for Keep going after a timeout. */
const AGAIN = CTA_HEIGHT + Space.l;
/** A beat on the last rep before the apps wake, so the count and his line land. */
const MET_BEAT_MS = 1_600;
/** Out of sight at least this long before he says "Go on." again on finding you. */
const GO_AGAIN_MS = 8_000;
/** The tracing over you: full strength in a plank, faint otherwise (as pose-overlay.tsx). */
const TRACE_COUNTING = 0.95;
const TRACE_IDLE = 0.5;

/** Dev and preview builds: the reel lines while counting (lines.ts `FILMING_LINES`), never in the App Store build. */
const FILMING = __DEV__ || process.env.EXPO_PUBLIC_DEV_LABS === '1';

/**
 * Push-ups (GAME_PLAN, "Wake-up methods"; camera version 2026-10-10): stand the phone on the
 * floor, facing you or side-on, and the front camera counts. This page explains the setup and asks for the
 * camera; Start opens the camera full screen (`PushupsCamera`). "Walk N steps instead" is always
 * on offer, like every method.
 */
export function PushupsView({
  goal,
  target,
  onMet,
  onSteps,
  footer,
  preview,
  morning,
  exercise = 'pushups',
}: {
  /** What the camera counts: push-ups, or dance (seconds straight, front-on). */
  exercise?: Exercise;
  /** The step goal, for "walk instead". */
  goal: number;
  /** The real morning's key, so its push-up total is kept across closing the camera. None in the wake lab. */
  morning?: string;
  /** The wake lab only (You → Developer → Push-up preview): forced states and a pretend body. Never the real morning. */
  preview?: PushupsPreview;
  /** Push-ups to do: the routine's `pushupGoal`. */
  target: number;
  onMet: () => void;
  onSteps: () => void;
  footer?: ReactNode;
}) {
  const camera = useCameraAccess();
  // The preview's "Continue" grants pretend access.
  const [previewGranted, setPreviewGranted] = useState(false);
  const setup = preview?.setup ?? 'real';
  // A preview's drawn body needs neither the camera nor the Swift module, so it shows on a build without them.
  const drawn = !!preview && (preview.scene !== 'camera' || !!fails(preview));
  const access: CameraAccess =
    setup === 'denied' ? 'denied' : setup === 'ask' && !previewGranted ? 'ask' : drawn ? 'granted' : camera.access;
  const request =
    setup === 'denied'
      ? async () => false
      : setup === 'ask' && !previewGranted
        ? async () => {
            setPreviewGranted(true);
            return true;
          }
        : camera.request;
  const available = (isPoseCameraAvailable || drawn) && setup !== 'oldBuild';
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<PoseCameraError | null>(null);
  const instead = `Walk ${goal} steps instead`;
  // Read each render: closing the camera re-renders this page with the total so far.
  const timed = isTimed(exercise);
  const done = timed ? 0 : getRepsDone(morning, exercise);
  const noun = EXERCISE_NOUN[exercise];
  // Screen Time or a profile keeps the camera off; Settings can't change that, so only walking is offered.
  const restricted = access === 'restricted' || failed === 'restricted';

  if (!available || restricted || failed === 'noCamera' || failed === 'model') {
    const why = !available
      ? `This build of the app can’t count ${noun} yet. It needs the next update.`
      : restricted
        ? 'The camera is restricted on this phone, by Screen Time or a profile.'
        : failed === 'model'
          ? 'The pose model didn’t load. Check the connection and try again.'
          : 'The front camera wouldn’t start.';
    return (
      <View style={styles.page}>
        <View style={styles.top}>
          <Voice text="I can't see you on this phone." />
          <Body>{`${why} Walk ${goal} steps instead; they count the same.`}</Body>
        </View>
        <View style={styles.flex} />
        <View style={styles.bottom}>
          {failed && !restricted ? <TextButton label="Try again" onPress={() => setFailed(null)} /> : null}
          <PrimaryButton label={instead} onPress={onSteps} />
          {footer}
        </View>
      </View>
    );
  }

  // The camera said no but access reads as granted again (back from Settings): Start, and it's tried again.
  const denied = access === 'denied' || (failed === 'denied' && access !== 'granted');
  const begin = async () => {
    haptic.tap();
    if (access !== 'granted' && !(await request())) return;
    setFailed(null);
    setOpen(true);
  };

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Voice text={denied ? 'I need the camera for this.' : LINES[exercise]('idle', 0, target, null)} />
        <Body>
          {denied
            ? `Camera access is off for Locturne, so I can’t count ${noun}. Turn it on in Settings.`
            : timed
              ? `Stand me up facing you, about four steps back, so I can see all of you, head to feet. Then dance for ${target} seconds straight. Stop, and it’s back to zero.`
              : `${SETUP_LONG[exercise]} Then ${
                done > 0 ? `${Math.max(0, target - done)} more ${noun}; you've done ${done}` : `${target} ${noun}`
              }. I count out loud.`}
        </Body>
      </View>

      <View style={styles.flex} />
      {denied || standsUp(exercise) ? null : <SetupSketch />}
      <View style={styles.flex} />

      <View style={styles.bottom}>
        {denied ? null : <Text style={styles.fine}>The camera looks for your body on this phone. Nothing is recorded.</Text>}
        <PrimaryButton
          // HIG: the button before Apple's prompt says Continue, never "Allow" (App Review 5.1.1(iv)).
          label={denied ? 'Open Settings' : access === 'ask' ? 'Continue' : 'Start'}
          onPress={begin}
          disabled={access === 'checking'}
        />
        <TextButton label={instead} onPress={onSteps} />
        {footer}
      </View>

      {open ? (
        <PushupsCamera
          target={target}
          morning={morning}
          preview={preview}
          exercise={exercise}
          onMet={() => {
            // Closed either way: if the morning ended meanwhile (bedtime came round), nothing
            // replaces this page, and the camera mustn't stay up on a finished set.
            setOpen(false);
            onMet();
          }}
          onClose={() => setOpen(false)}
          onError={(reason) => {
            setOpen(false);
            setFailed(reason);
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * The setup at a glance: the phone on its side leaning on the floor, you side-on in front of it,
 * in a plank. Left out on short screens, where Start comes first.
 */
function SetupSketch() {
  const { height } = useWindowDimensions();
  if (height < 700) return null;
  const ink = Nocturne.text2;
  const faint = Nocturne.text3;
  return (
    <View style={styles.sketch} accessible accessibilityLabel="The phone leaning on the floor, two steps from you.">
      <Svg width={260} height={110} viewBox="0 0 260 110">
        <Line x1={8} y1={98} x2={252} y2={98} stroke={faint} strokeWidth={1.5} strokeLinecap="round" />
        {/* The phone on its long edge, leaning back a little, camera facing you. */}
        <Rect x={8} y={72} width={48} height={24} rx={5} stroke={ink} strokeWidth={2.5} fill="none" transform="rotate(-8 32 96)" />
        <Circle cx={51} cy={80} r={1.8} fill={ink} />
        {/* You, in a plank, head toward the phone. */}
        <Circle cx={96} cy={60} r={7.5} stroke={ink} strokeWidth={2.5} fill="none" />
        <Line x1={106} y1={66} x2={232} y2={92} stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
        <Line x1={108} y1={67} x2={108} y2={97} stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
        <Line x1={232} y1={92} x2={238} y2={97} stroke={ink} strokeWidth={2.5} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/**
 * A neutral dark fade, so white type reads over the picture. Black only, never tinted. Its width in
 * points: "100%" inside the turned layer came out the upright screen's width, so on its side each
 * fade stopped halfway along with a hard edge (user 2026-10-29).
 */
function Scrim({ width, height, flip }: { width: number; height: number; flip?: boolean }) {
  const id = flip ? 'scrimUp' : 'scrimDown';
  return (
    <Svg width={width} height={height} style={flip ? styles.scrimBottom : styles.scrimTop} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1={flip ? '1' : '0'} x2="0" y2={flip ? '0' : '1'}>
          <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} fill={`url(#${id})`} />
    </Svg>
  );
}

type ViewHint = PhoneHint;

const PHONE_LINES: Record<ViewHint, string> = {
  flat: 'Stand me up. I can only see the ceiling.',
  upsideDown: 'Other way up. Please.',
  tall: 'On my side. I can’t fit all of you in.',
};

/** Which way the phone stands: the preview's pretend one, or the accelerometer's. Upright until it knows. */
function useTurn(
  live: boolean,
  preview?: PushupsPreview,
  standing = false,
  long = false,
): { turn: PhoneTurn; hint: ViewHint | null; upright: boolean } {
  const sensed = usePhone(live);
  // Dance stands the phone up: the preview's sideways default (push-ups') doesn't apply to it.
  const sideways = preview?.phone === 'sideways' || preview?.phone === 'sidewaysOther';
  const forced = preview && preview.phone !== 'sensor' && !(standing && sideways) ? PREVIEW_PHONES[preview.phone] : null;
  const turn = forced?.turn ?? sensed.turn ?? 'portrait';
  const hint = forced ? (live ? forced.hint : null) : sensed.hint;
  // `upright` is the accelerometer's alone, never a preview's pretend turn: the camera learns its angle from it.
  const upright = sensed.turn === 'portrait' && sensed.hint !== 'flat';
  // Nudged to turn it only for the bench press (`long`): lying on a bench you're as long as the
  // picture is wide, and upright the feet fall off the edge, and they're how a bench is told
  // from a bed (the user's set, 2026-11-22: phone upright and close, every rep lost). Dance
  // stands it up (a standing body is tall), and push-ups count facing the camera too
  // (2026-11-16), where upright sees all of you.
  return { turn, hint: hint === 'tall' && !long ? null : hint, upright };
}

/**
 * The wake lab's numbers, for tuning on a phone (docs/PUSHUP_TESTS.md): what the rules see right
 * now against what a rep needs. The thresholds are JS, so they can be changed by update, not build.
 */
function TuningReadout({ session, pose }: { session: PushupsSession | null; pose: PoseFrame | null }) {
  if (!session) return null;
  const n = (v: number | null, digits = 0) => (v === null ? '–' : v.toFixed(digits));
  const R = rulesFor(session.exercise);
  const d = session.dance;
  const tr = session.travel;
  const lines = tr
    ? [
        `${session.exercise} · ${session.status}${session.hint ? ` / ${session.hint}` : ''} · ${tr.phase}${session.miss ? ` · miss ${session.miss}` : ''}`,
        tr.info || '–',
        `depth ${tr.depth.toFixed(2)}  best ${tr.best.toFixed(2)}  rest ${tr.restRun}  work ${tr.workRun}  cheat ${tr.cheatRun}`,
      ]
    : d
    ? [
        `dance · ${session.status}${session.hint ? ` / ${session.hint}` : ''}${session.miss ? ` · ${session.miss}` : ''}`,
        `energy ${d.energy.toFixed(2)}  (need ${DANCE.move})  legs ${d.leg.toFixed(2)}  (need ${DANCE.legMove})`,
        `run ${(d.runMs / 1000).toFixed(1)}s  breaks after ${DANCE.breakMs / 1000}s still`,
      ]
    : [
    `${session.exercise} · ${session.status}${session.hint ? ` / ${session.hint}` : ''}${session.miss ? ` · miss ${session.miss}` : ''}`,
    `elbow ${n(session.elbow)}°  (down ≤${R.downDeg}, up ≥${R.upDeg})`,
    `drop ${n(session.drop, 2)}  (need ${R.minDrop}, or ${R.deepDrop} held)  low frames ${session.lowFrames}`,
      ];
  // What the iPhone handed over: the picture's size, how it was read (and how long MediaPipe takes a
  // frame), and how sure it was.
  const info = pose?.info;
  const took = info?.trackMs ? ` ${info.trackMs}ms` : '';
  if (info) lines.push(`${info.w}×${info.h} ${info.upright ? 'stood up' : 'old table'} · read ${info.read}${took} · seen ${info.score.toFixed(2)}/4`);
  // Push-ups facing the camera: which front-on check turns this frame away, if one does.
  if (!d && !tr && pose && session.view === 'front') lines.push(`front: ${frontRule(pose.joints) ?? 'plank ok'}`);
  return (
    <View style={styles.tuning} pointerEvents="none">
      {lines.map((l) => (
        <Text key={l} style={styles.tuningText}>
          {l}
        </Text>
      ))}
    </View>
  );
}

/** The preview's broken camera, if it asks for one. */
const fails = (p: PushupsPreview) => (p.setup === 'noCamera' || p.setup === 'model' ? p.setup : undefined);

const moodFor = (s: PushupsSession | null): LocMood => {
  if (!s || s.status === 'finding') return 'groggy';
  if (s.status === 'met') return 'smug';
  if (s.miss) return 'betrayed';
  return 'awake';
};

/** The ledge floods up over everything, then drains back down into the turned layout. */
const FLOOD_UP = { duration: 480, easing: Easing.bezier(0.45, 0, 0.55, 1) };
const FLOOD_DOWN = { duration: 900, easing: Easing.bezier(0.22, 1, 0.36, 1) };
/** A beat fully black while the new layout settles under it. */
const FLOOD_HOLD_MS = 140;

/**
 * Turning with the phone (user 2026-10-29: tilting the layout round looked glitchy). The black
 * ledge floods up over the picture, the screen swaps to the turned layout under it, and the black
 * drains back down to the new ledge, the picture and Loc coming back as it goes. `flood` is 0 (the
 * ledge where it sits) to 1 (black to the top); `shown` is the turn laid out, which trails `turn`
 * while it's black. Transform and opacity only (the iOS fast path). Reduce Motion: quicker, same shape.
 */
function useFlood(turn: PhoneTurn) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(turn);
  const flood = useSharedValue(0);

  useEffect(() => {
    if (turn === shown) return;
    const swap = (finished?: boolean) => {
      'worklet';
      if (finished) scheduleOnRN(setShown, turn);
    };
    flood.set(withTiming(1, reduced ? { duration: 120 } : FLOOD_UP, swap));
  }, [turn, shown, reduced, flood]);

  useEffect(() => {
    flood.set(withDelay(FLOOD_HOLD_MS, withTiming(0, reduced ? { duration: 160 } : FLOOD_DOWN)));
  }, [shown, reduced, flood]);

  return { shown, flood };
}

/**
 * The ledge's top corners: the black curves up into the picture's rounded bottom corners, as
 * the camera card's rounded bottom (CARD_RADIUS, CARD_SIDE in from the edges).
 */
function Corners({ width }: { width: number }) {
  const R = CARD_RADIUS;
  const m = CARD_SIDE;
  return (
    <Svg width={width} height={R} pointerEvents="none">
      <Path d={`M0 0 L0 ${R} L${m + R} ${R} A${R} ${R} 0 0 1 ${m} 0 Z`} fill="#000000" />
      <Path d={`M${width} 0 L${width} ${R} L${width - m - R} ${R} A${R} ${R} 0 0 0 ${width - m} 0 Z`} fill="#000000" />
    </Svg>
  );
}

/** The camera as a card (user 2026-11-16, after Erly): black margins this wide at the sides, corners this round. */
const CARD_SIDE = 10;
const CARD_RADIUS = 28;
/** The black band over the card with the app's name in it, under the status bar. */
const TITLE_BAR = 52;

/**
 * Black all round the camera but a rounded card: the band with the name at the top, thin sides.
 * The bottom corners are the ledge's own (`Corners`), so the black can flood up from there when
 * the screen turns. The camera itself stays full screen underneath, so the joints still come back
 * in the whole screen's points.
 */
function CardFrame({ width, height, top }: { width: number; height: number; top: number }) {
  const R = CARD_RADIUS;
  const m = CARD_SIDE;
  const r = width - m;
  // Down to below the screen: the ledge covers the bottom, and its corners round it.
  const b = height + R;
  return (
    <Svg width={width} height={height} style={styles.frame} pointerEvents="none">
      <Path
        fillRule="evenodd"
        fill="#000000"
        d={`M0 0 H${width} V${height} H0 Z M${m + R} ${top} H${r - R} A${R} ${R} 0 0 1 ${r} ${top + R} V${b} H${m} V${top + R} A${R} ${R} 0 0 1 ${m + R} ${top} Z`}
      />
    </Svg>
  );
}

/** What the count says it's counting. */
export const EXERCISE_NOUN: Record<Exercise, string> = { pushups: 'push-ups', dance: 'seconds', pullups: 'pull-ups', bench: 'bench reps' };

/** His lines for each exercise (lib/wake/lines.ts). */
const LINES: Record<Exercise, (status: PushupsStatus | 'idle', reps: number, goal: number, miss: Miss | null, hint?: Hint | null) => string> = {
  pushups: pushupsLine,
  dance: danceLine,
  pullups: pullupsLine,
  bench: benchLine,
};

/** Where the phone goes, before Start. Dance says its own (timed). */
const SETUP_LONG: Record<Exercise, string> = {
  pushups: 'Lean me against something on the floor, two steps away, facing you or side-on.',
  dance: 'Stand me up facing you, about four steps back.',
  pullups: 'Stand me up on the floor a few steps from the bar, tilted back so I can see your hands on it and all of you under it.',
  bench: 'Lay me on my side on the floor a few steps from the bench, side-on to you, so I can see all of you, feet on the floor too.',
};

/**
 * The set itself, full screen: the front camera, you traced in white over it, the count big at
 * the top, and Loc, black as on Home, standing on a black ledge at the bottom that fills as the
 * reps come, saying what he thinks of it. Nothing else to read: the phone is on the floor and
 * you're down there, so he says the count out loud too. Walking instead is on Home, not here.
 */
export function PushupsCamera({
  target,
  onMet,
  onClose,
  onError,
  preview,
  morning,
  exercise = 'pushups',
}: {
  target: number;
  morning?: string;
  exercise?: Exercise;
  preview?: PushupsPreview;
  onMet: () => void;
  onClose: () => void;
  onError: (reason: PoseCameraError) => void;
}) {
  const safe = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const drawn = !!preview && (preview.scene !== 'camera' || !!fails(preview));
  // The iPhone traces you itself, with each frame (PoseCameraModule.swift); the screen only draws it
  // for the web preview and the drawn demo bodies. Then the joints needn't reach the screen at all,
  // which spares a re-render of everything on it fifteen times a second.
  const screenTraces = drawn || !tracesItself;
  const { session, pose, start, cancel, onPose } = usePushups(target, preview?.fastTimeout ? FAST_TIMEOUT_MS : undefined, morning, exercise, {
    keepPose: screenTraces || !!preview?.readout,
  });

  const status = session?.status ?? 'finding';
  const timedOut = status === 'timedOut';
  // The phone on its side (the main way for push-ups) or upright. The app stays portrait; this screen turns its
  // own contents to stand up with the phone, as the Camera app turns its icons, and the camera is
  // told the same, so the joints come back in the turned screen's points (PoseCameraModule.swift).
  const { turn: sensed, hint: phone, upright } = useTurn(status !== 'met' && !timedOut, preview, standsUp(exercise), exercise === 'bench');
  const { shown: turn, flood } = useFlood(sensed);
  const side = turn !== 'portrait';
  const width = side ? screen.height : screen.width;
  const height = side ? screen.width : screen.height;
  // The notch and the home bar end up at the turned screen's ends.
  const insets = {
    top: side ? Space.l : safe.top,
    bottom: side ? Space.l : safe.bottom,
    left: turn === 'landscapeLeft' ? safe.top : turn === 'landscapeRight' ? safe.bottom : 0,
    right: turn === 'landscapeLeft' ? safe.bottom : turn === 'landscapeRight' ? safe.top : 0,
  };
  // Smaller on an SE, and sideways, so the count leaves room for you in the picture.
  const short = height < 700;
  const reps = session?.reps ?? 0;
  const met = status === 'met';
  const counting = status === 'counting' || met;
  // His bubble waits for him: he runs in under the covers first.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setArrived(true), ARRIVE_MS);
    return () => clearTimeout(t);
  }, []);
  const metNow = useRef(met);
  useEffect(() => {
    metNow.current = met;
  }, [met]);

  // Start as the camera opens; the session ends with the screen. A finished set's last count
  // is left to finish rather than cut off.
  useEffect(() => {
    start();
    return () => {
      cancel();
      if (!metNow.current) hush();
    };
  }, [start, cancel]);

  // VoiceOver reads the count itself; his voice on top of it would talk over it.
  const silent = useRef(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => (silent.current = on))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (on) => (silent.current = on));
    return () => sub.remove();
  }, []);

  // Each rep: the count out loud, and a tap. Not the morning's saved total the session opens on.
  const said = useRef<number | null>(null);
  const live = session !== null;
  useEffect(() => {
    if (!live) return;
    if (said.current !== null && reps > said.current) {
      haptic.tick();
      play('tick', 0.7);
      // A rep counted: you're up, so the alarm's backup rings go (lib/alarm).
      markOutOfBedNow();
      if (!silent.current) say(spokenRep(reps, target));
      AccessibilityInfo.announceForAccessibility(`${reps} of ${target}`);
    }
    said.current = reps;
  }, [live, reps, target]);

  // Found you: say go, out loud, since you may already be down there. Once, and again only after
  // you've been out of sight a good while: when the camera keeps losing and finding you, it said
  // "Go." every time it found you again (user, 2026-10-14).
  const seen = status === 'counting';
  const lostAt = useRef<number | null>(null);
  const saidGo = useRef(false);
  useEffect(() => {
    if (!seen) {
      if (saidGo.current && lostAt.current === null) lostAt.current = Date.now();
      return;
    }
    const away = lostAt.current === null ? 0 : Date.now() - lostAt.current;
    lostAt.current = null;
    if (silent.current || (saidGo.current && away < GO_AGAIN_MS)) return;
    say(saidGo.current || (said.current ?? 0) > 0 ? 'Go on.' : 'Go.');
    saidGo.current = true;
  }, [seen]);

  // Read when the beat ends, so a parent re-rendering meanwhile doesn't restart it.
  const onMetNow = useRef(onMet);
  useEffect(() => {
    onMetNow.current = onMet;
  }, [onMet]);
  // Once: after the beat, or straight away if the screen is closed during it (the reps are done).
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onMetNow.current();
  };
  const finishNow = useRef(finish);
  useEffect(() => {
    finishNow.current = finish;
  });
  useEffect(() => {
    if (!met) return;
    const t = setTimeout(() => finishNow.current(), MET_BEAT_MS);
    return () => clearTimeout(t);
  }, [met]);
  const close = () => (met ? finish() : onClose());

  // The phone lying flat, upside down or upright: say that first, it's why he can't see (all of) you.
  // His bubble is the only words on the picture: the setup is on Home, before Start.
  // Bench upright: only until it's counting with the feet seen. Far enough back, upright sees them too.
  const nudge = phone === 'tall' && status === 'counting' ? null : phone;
  const line = nudge
    ? PHONE_LINES[nudge]
    : exercise === 'pushups'
      ? pushupsLine(status, reps, target, session?.miss ?? null, session?.hint ?? null, FILMING)
      : LINES[exercise](status, reps, target, session?.miss ?? null, session?.hint ?? null);
  const locH = Math.round((LOC_PT * LOC_VIEW.height) / LOC_VIEW.width);
  // The same object between renders: the camera can re-render this often (the web preview), and
  // Loc's DOM view would otherwise be handed new props every time. The whole width, as on Home,
  // so the covers he runs in under bend up the ledge's corners at the screen's edges.
  const dom = useMemo(
    () => ({
      style: { width, height: locH, backgroundColor: 'transparent' },
      scrollEnabled: false,
      bounces: false,
      contentInsetAdjustmentBehavior: 'never' as const,
    }),
    [width, locH],
  );
  const ledge = (side ? LEDGE_SIDE : LEDGE + Math.max(insets.bottom, Space.l)) + (timedOut ? AGAIN : 0);
  const ends = { paddingLeft: Gap.gutter + insets.left, paddingRight: Gap.gutter + insets.right };
  // Loc in the bottom-left corner, out of the way of you, his bubble over him reading from the
  // same edge (user 2026-10-29: in the middle, he and his lines covered the person).
  // Dance, though, has him in the middle (user 2026-11-07): you stand well back, so he's under
  // your feet, not over you.
  // In the middle for both now, small, standing on the card's bottom edge (user 2026-11-16).
  const offset = 0;
  const cardTop = insets.top + TITLE_BAR;
  // The black: sits as the ledge, and floods up to the top while the screen turns.
  const ground = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - flood.get()) * (height - ledge) }] }));
  // The meter goes first as the black comes up, and comes back last.
  const ledgeIn = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - flood.get() * 3) }));

  return (
    // Fades in; but once the set's met it goes in a cut: its fade out flashed white, and the payoff
    // can't come up until it's gone, so Home sat there between (user's recordings, 2026-11-21).
    <Modal
      visible
      animationType={met ? 'none' : 'fade'}
      presentationStyle="fullScreen"
      onRequestClose={close}
      statusBarTranslucent
    >
      <View style={styles.camera}>
        {drawn ? null : (
          <PoseCameraView
            style={StyleSheet.absoluteFill}
            // Still live through the beat after the last rep: off, the picture froze on its last frame
            // there, which read as the app hanging (user, 2026-11-21). The count's over either way.
            active={!timedOut}
            turn={turn}
            upright={upright}
            trace={counting ? TRACE_COUNTING : TRACE_IDLE}
            onPose={onPose}
            onCameraError={onError}
          />
        )}
        {/* Everything over the picture, turned to stand up with the phone. */}
        <View
          style={[
            styles.turned,
            { width, height, left: (screen.width - width) / 2, top: (screen.height - height) / 2 },
            side && { transform: [{ rotate: `${TURN_DEG[turn]}deg` }] },
          ]}
        >
          {drawn ? (
            <DemoCamera
              style={StyleSheet.absoluteFill}
              scene={preview!.scene === 'camera' ? 'nobody' : sceneFor(exercise, preview!.scene)}
              fail={fails(preview!)}
              active={!timedOut}
              onPose={onPose}
              onCameraError={onError}
              tagTop={insets.top + (side ? 96 : 180)}
            />
          ) : null}
          {screenTraces ? <PoseOverlay pose={pose} counting={counting} /> : null}
          <Scrim width={width} height={cardTop + (side ? 110 : 170)} />
          <Scrim width={width} height={ledge + Space.xxxl} flip />
          {/* The name over the camera, so every screen recording says what the app is (user 2026-11-16, after Erly). */}
          <CardFrame width={width} height={height} top={cardTop} />
          <View style={[styles.titleBar, { top: insets.top, height: TITLE_BAR }]} pointerEvents="none">
            {/* The wordmark, crescent "c" and all (user 2026-11-17), at the old 22pt title's size. */}
            <Wordmark height={20} />
          </View>

          <View
            style={[styles.reading, { top: cardTop + (side || short ? Space.s : Space.l) }]}
            accessible
            accessibilityLabel={`${reps} of ${target} ${EXERCISE_NOUN[exercise]}.`}
          >
            {/* Rolls each rep, as Home's and the onboarding's counts do. Dance counts its seconds the
                same way (user 2026-11-16: the same as push-ups), in place of the ring. */}
            <View style={[styles.reading2, !counting && styles.countIdle]}>
              <CountText value={String(reps)} size={short || side ? 68 : 96} />
              <Text style={styles.of} maxFontSizeMultiplier={1.4}>{`of ${target} ${EXERCISE_NOUN[exercise]}`}</Text>
            </View>
          </View>

          <Pressable
            onPress={close}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={met ? 'Done' : 'Stop'}
            style={({ pressed }) => [styles.close, { top: insets.top + (TITLE_BAR - 36) / 2, right: Gap.gutter + insets.right }, pressed && styles.pressed]}
          >
            <SymbolView name={sym('xmark', 'close')} size={15} weight="bold" tintColor={Nocturne.text} />
          </Pressable>

          {preview?.readout ? <TuningReadout session={session} pose={pose} /> : null}

          <View style={[styles.loc, { height: locH, bottom: ledge - 1 }]} pointerEvents="none">
            <LocStage mood={moodFor(session)} share={LOC_PT / width} offset={offset} present dom={dom} />
          </View>
          {arrived ? (
            <View
              style={[styles.speech, styles.speechMiddle, { bottom: ledge + Math.round(locH * BUBBLE_AT) }]}
              pointerEvents="box-none"
            >
              {/* One line, whatever he says: iOS shrinks the words to fit the card (user 2026-11-16). */}
              <LocBubble key={line} line={line.replace(/\*/g, '')} onDismiss={() => {}} smoked room={BUBBLE_ONE_LINE} wide={width - 2 * Gap.gutter} />
            </View>
          ) : null}

          <Animated.View style={[styles.ground, { height: height + CARD_RADIUS }, ground]} pointerEvents="none">
            <Corners width={width} />
            <View style={styles.black} />
          </Animated.View>
          <Animated.View style={[styles.ledge, ends, { height: ledge, paddingBottom: side ? Space.m : Math.max(insets.bottom, Space.l) }, ledgeIn]}>
            <CameraBar progress={session ? repProgress(session) : 0} />
            {timedOut ? (
              // The reps done stay: a long set with a break in it carries on from where it was.
              <Animated.View entering={FadeIn.duration(250)} style={side && styles.againSide}>
                <PrimaryButton label={reps > 0 ? 'Keep going' : 'Start again'} onPress={start} />
              </Animated.View>
            ) : null}
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: Space.l },
  flex: { flex: 1, minHeight: Space.xl },
  top: { gap: Space.l, marginTop: Space.xxl },
  bottom: { gap: Space.l, paddingBottom: Space.s },
  fine: { ...Type.caption, color: Nocturne.text3, textAlign: 'center' },
  sketch: { alignItems: 'center' },

  camera: { flex: 1, backgroundColor: '#000000' },
  turned: { position: 'absolute', overflow: 'hidden' },
  scrimTop: { position: 'absolute', top: 0, left: 0 },
  scrimBottom: { position: 'absolute', bottom: 0, left: 0 },
  frame: { position: 'absolute', top: 0, left: 0 },
  titleBar: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  reading2: { alignItems: 'center' },
  of: { ...Type.caption, color: 'rgba(255,255,255,0.8)', fontWeight: '500', marginTop: -Space.xs },
  close: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  pressed: { opacity: 0.6 },
  reading: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  countIdle: { opacity: 0.45 },
  timer: { alignItems: 'center' },
  loc: { position: 'absolute', left: 0, right: 0 },
  tuning: { position: 'absolute', top: '30%', left: Gap.gutter, right: Gap.gutter, padding: Space.s, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.6)' },
  tuningText: { ...Type.caption, color: Nocturne.text, fontVariant: ['tabular-nums'] },
  speech: { position: 'absolute', alignItems: 'flex-start' },
  speechMiddle: { left: Gap.gutter, right: Gap.gutter, alignItems: 'center' },
  ground: { position: 'absolute', left: 0, right: 0, top: -CARD_RADIUS },
  black: { flex: 1, backgroundColor: '#000000' },
  ledge: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: Space.l, gap: Space.l },
  againSide: { alignSelf: 'flex-end', minWidth: 220 },
});
