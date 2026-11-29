'use no memo';
// Reads the App Group stores during render (routine, passes, limits…), which change outside
// React. The React Compiler would cache those reads from the first render (Home mounts under
// onboarding before a routine exists, and showed the defaults after), so it stays out here.

import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/text';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useProtection } from '@/hooks/use-protection';
import { isPickerSettling, settlePicker } from '@/features/apps/picker-settle';
import { sym } from '@/components/grouped-list';
import { ScreenTimePicker } from '@/components/screen-time-picker';
import { TextButton } from '@/components/buttons';
import { askAccessAgain } from '@/lib/ask-access';
import * as haptic from '@/lib/haptics';
import { play } from '@/lib/sound';
import { onLockChange, syncLock } from '@/lib/lock-controller';
import {
  getAccess,
  getProtection,
  getNap,
  hasSelection,
  isNightHeld,
  isScreenTimeAvailable,
  isStoodDown,
  NapClockChangeError,
  peekNap,
  nightPickCount,
  selectionSize,
  shownSelection,
  startNap,
  type ActiveNap,
  type SelectionId,
} from '@/lib/screen-time';
import { formatPreset, noOrphan } from '@/lib/text';
import {
  APP_FONT,
  DisplayFont,
  Nocturne,
  Space,
  Type,
} from '@/theme';

import { HoldButton } from '../../../modules/hold-button';
import { LengthRuler } from './length-ruler';
import { closeNapAdd, openNapAdd } from './nap-add';
import { NapClock } from './nap-clock';
import { NapCountdown } from './nap-countdown';
import { holdNapLook } from './nap-hold';
import { NAP_SWAP_MS, span } from './nap-motion';
import { NapRow } from './nap-row';
import { shownLine, type NapLine } from './nap-line';
import { closeSleepSheet, SHEET_PADDING } from './sleep-sheet';
import { DEFAULT_MOON, useMoon } from '../moons/moon-theme';
import type { MoonDef } from '../moons/moon-types';
import { useSideways } from './use-sideways';


/**
 * The Sleep sheet, GAME_PLAN's "Block now": tuck him in for a while, and the bedtime apps (or
 * apps picked just for naps) sleep with him. Phone calls always get through. It starts at
 * once because it only tightens things; waking him early takes a deliberate confirmation.
 *
 * The nap lives in the App Group (`startNap`), and iOS wakes the apps at the end even if
 * the app is closed, so this screen only mirrors it. Apps another rule still holds (the
 * always list, the night lock, a used-up limit) stay asleep when it ends.
 */

/** 25 → "25 min", 60 → "1 hr", 75 → "1 hr 15 min". */
const lengthLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
};

type List = ActiveNap['list'];

/**
 * The hold's fill: the sky's lit colour at the top, shading down to its dark, in the worn
 * moon's colours (user 2026-11-02: a green moon, a green fill). Moonlight keeps the blues it was
 * tuned with; the rest mix the same way from their orb (its dark-to-mid for the bottom, mid-to-lit
 * for the top), which lands Moonlight's own orb on about those blues.
 */
const MOONLIGHT_FILL = { top: '#4467B8', bottom: '#16254F' };
const mixHex = (a: string, b: string, t: number) => {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
};
export const holdFill = (moon: MoonDef) =>
  moon.id === DEFAULT_MOON.id ? MOONLIGHT_FILL : { top: mixHex(moon.orb[1], moon.orb[2], 0.5), bottom: mixHex(moon.orb[0], moon.orb[1], 0.5) };

/** "1 pick", "3 picks". A whole category is one pick: iOS won't say how many apps it holds. */
const countPicks = (n: number) => (n === 1 ? '1 pick' : `${n} picks`);

/** Loc's lines (VOICE.md line bank). */
const LINES: Record<NapLine, string> = {
  idle: 'Finally. Some quiet.',
  // Says what happened, plainly, the moment it does (user 2026-11-28).
  napping: 'Your apps are sleeping.',
  ended: "I'm up. Don't talk to me yet.",
  woken: 'Fine. *Fine.*',
};

type Nap = ActiveNap;

/** Why a nap can't start right now, or null if it can. */
function blocker(list: List): string | null {
  if (!isScreenTimeAvailable()) return 'Block now needs Screen Time, which only iPhone has.';
  if (getProtection() !== 'on') return 'Turn on Screen Time access first.';
  if (isStoodDown()) return 'Block now needs a subscription. Subscribe from the You tab.';
  if (list === 'night' && nightPickCount() === 0) {
    // A night pass parks the picks until the next bedtime (`pauseNightUntil`): they're
    // still chosen, just awake, and a nap on the empty live list would shield nothing.
    return shownSelection('night').size > 0
      ? 'Your bedtime apps are awake until bedtime after your pass. Pick apps for this session instead.'
      : 'Pick your bedtime apps on the Apps tab first.';
  }
  if (list === 'block' && !hasSelection('block')) return 'Pick the apps for this session first.';
  if (list === 'night' && isNightHeld()) return 'Your bedtime apps are already asleep.';
  return null;
}

/** "1 minute", "3 minutes". */
const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

/** 1453 seconds → "24:13"; an hour or more, "2:09:57", as a timer reads. */
function clock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** 7797 seconds → "2 hours 10 minutes"; under an hour, "25 minutes". */
function spokenLeft(seconds: number) {
  const m = Math.max(0, Math.ceil(seconds / 60));
  const h = Math.floor(m / 60);
  if (!h) return plural(m, 'minute');
  return m % 60 ? `${plural(h, 'hour')} ${plural(m % 60, 'minute')}` : plural(h, 'hour');
}

const timeOf = (ms: number) => {
  const d = new Date(ms);
  return formatPreset(d.getHours() * 60 + d.getMinutes());
};


/** With Screen Time access off, where Block now sends a tap that would need it. */
const CONTINUE_FIRST = 'Screen Time access is off. Tap Continue to turn it back on first.';
export function NapScreen() {
  const fill = holdFill(useMoon());
  const [protection, recheckProtection] = useProtection();
  // Asking again would bring up Apple's prompt: revoked in Settings, or never granted.
  const accessOff = isScreenTimeAvailable() && (protection === 'off' || getAccess() !== 'approved');

  const [length, setLength] = useState(30);
  const [list, setList] = useState<List>('night');
  const [picking, setPicking] = useState(false);
  const [picks, setPicks] = useState(0);
  const [nap, setNap] = useState<Nap | null>(null);
  const [line, setLine] = useState<NapLine>('idle');
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [focused, setFocused] = useState(false);
  /** Apple's picker is open to add apps to the running nap: the list it writes (`openNapAdd`). */
  const [adding, setAdding] = useState<SelectionId | null>(null);
  // Bumped as each nap starts, so the hold button under Done comes back unfilled afterwards.
  const [holdKey, setHoldKey] = useState(0);
  // Opened from Home's Add apps: Apple's picker for the running nap, once it's found.
  const params = useLocalSearchParams<{ add?: string; demo?: string }>();
  const wantsAdd = useRef(params.add === '1');
  // Dev only, in a browser (/sleep?awake=1&demo=1): a made-up nap, to watch the sheet change
  // without Screen Time. Nothing is blocked.
  const pretend = __DEV__ && params.demo === '1' && !isScreenTimeAvailable();
  const reduced = useReducedMotion();
  // The change from picking to running, and back (nap-motion.ts). Jumps when the sheet opens
  // onto a nap already running; plays when one starts or ends with the sheet up.
  const swap = useSharedValue(0);
  const jump = useRef(true);
  useEffect(() => {
    const to = nap ? 1 : 0;
    swap.set(jump.current ? to : withTiming(to, { duration: reduced ? 200 : NAP_SWAP_MS, easing: Easing.linear }));
    jump.current = false;
  }, [nap, reduced, swap]);
  // Home changes to the nap only once this sheet has gone down (nap-hold.ts).
  useEffect(() => () => holdNapLook(false), []);
  // Turning the phone on its side mid-nap shows the moon clock. Only listens while it could.
  const side = useSideways(nap !== null && focused && protection === 'on');

  // A stand-down (a lapse found on return) or a pass ends the nap while this sheet is open.
  useEffect(() => onLockChange(() => isScreenTimeAvailable() && setNap(peekNap())), []);

  // Pick up a nap started earlier (or one iOS already ended) whenever the sheet opens or comes back.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      if (isScreenTimeAvailable()) {
        const found = getNap();
        jump.current = true;
        setNap(found);
        // One running already reads as this sheet's own, so ending it some other way reads as ended.
        if (found) setLine('napping');
        setNow(Date.now());
        setPicks(selectionSize('block'));
      }
      return () => setFocused(false);
    }, []),
  );

  // One tick a second while napping, and every 30 s otherwise (for "until 3:12 pm").
  // On its side the clock shows whole minutes, so it only ticks as each one turns over,
  // and every second again for the last minute.
  useEffect(() => {
    const ms = nap ? nap.end - Date.now() : 0;
    const delay = !nap ? 30_000 : side && ms > 61_000 ? (ms % 60_000 || 60_000) + 20 : 1000;
    const id = setTimeout(() => {
      const t = Date.now();
      setNow(t);
      if (nap && t >= nap.end) {
        haptic.done();
        play('chime', 0.7);
        // Tidies up if iOS hasn't yet, and puts the shields' words back.
        if (isScreenTimeAvailable()) syncLock();
        setNap(null);
        setLine('ended');
      }
    }, delay);
    return () => clearTimeout(id);
  }, [nap, side, now]);

  const choose = (next: List) => {
    setList(next);
    setNotice(null);
    // Switching to Pick apps always opens Apple's picker, even with picks saved from last
    // time: the half only shows a count, so this is where you see (and change) what they are
    // (user, 2026-11-08).
    if (next === 'block' && isScreenTimeAvailable()) pickApps();
  };
  const refreshPicks = () => setPicks(isScreenTimeAvailable() ? selectionSize('block') : 0);

  // The notice sits under the button; iOS has no live regions, so VoiceOver is told directly.
  const refuse = (why: string) => {
    setNotice(why);
    AccessibilityInfo.announceForAccessibility(why);
  };

  const start = async () => {
    if (pretend) {
      setNow(Date.now());
      setNap({ start: Date.now(), end: Date.now() + length * 60_000, list });
      setLine('napping');
      setHoldKey((k) => k + 1);
      holdNapLook(true);
      return;
    }
    if (isPickerSettling(list)) return refuse("Your app picks are still saving. Try again in a moment.");
    // Only Continue brings up Apple's prompt (App Review 5.1.1(iv), 2026-11-16).
    if (accessOff) return refuse(CONTINUE_FIRST);
    // Access not set up yet but granted: asking again just sets it up, no prompt.
    if (isScreenTimeAvailable() && getProtection() !== 'on') {
      const allowed = await askAccessAgain();
      recheckProtection();
      if (!allowed) return;
    }
    const why = blocker(list);
    setNotice(null);
    if (why) return refuse(why);
    setStarting(true);
    try {
      const started = await startNap(list, length);
      // Loc's Block now words on the shield (shield-copy.ts), unless the night or morning
      // lock holds these apps too, whose words and morning tap matter more.
      syncLock();
      recheckProtection();
      setNow(Date.now());
      setNap(started);
      setLine('napping');
      setHoldKey((k) => k + 1);
      holdNapLook(true);
      // The apps going to sleep (lib/sound.ts): the latch and the shh.
      play('lock');
    } catch (error) {
      refuse(error instanceof NapClockChangeError ? error.message : "iOS wouldn't start Block now. Try again in a moment.");
    } finally {
      setStarting(false);
    }
  };
  // Early exits use the same deliberate emergency/pass flow as every other lock.

  // A pass, an emergency unlock or a lapse can end the nap with only `setNap` above.
  const shown = shownLine(line, nap !== null);
  const left = nap ? (nap.end - now) / 1000 : 0;
  const done = nap ? 1 - left / ((nap.end - nap.start) / 1000) : 0;
  const napProtected = protection === 'on' || pretend;
  const napStatus = nap && napProtected
    ? `Apps asleep until ${timeOf(nap.end)}`
    : 'Screen Time protection is off.';

  const changeLength = (minutes: number) => {
    haptic.tap();
    setLength(minutes);
  };

  // Under the time, where the reference has its "Focus ›": what sleeps, until when.
  const until = nap ? napStatus : `Apps asleep until ${timeOf(now + length * 60_000)}`;
  const pickApps = async () => {
    if (!isScreenTimeAvailable()) return refuse("Apple's app picker only opens on iPhone.");
    if (isPickerSettling('block')) return;
    // Apple's picker needs access. With it off, Continue asks for it, not this (App Review 5.1.1(iv)).
    if (accessOff) return refuse(CONTINUE_FIRST);
    if (getProtection() !== 'on') {
      const allowed = await askAccessAgain();
      recheckProtection();
      if (!allowed) return;
    }
    setPicking(true);
  };
  // Mid-nap: more apps join at once (user, 2026-10-15). Taking any off waits for the end (nap-add.ts).
  const addApps = async () => {
    if (!nap || isPickerSettling(nap.list)) return;
    if (getProtection() !== 'on') {
      const allowed = await askAccessAgain();
      recheckProtection();
      if (!allowed) return;
    }
    setNotice(null);
    setAdding(openNapAdd());
  };
  const addClosed = (list: SelectionId) => {
    setAdding(null);
    const napList = nap?.list ?? 'block';
    // The library saves the picks a moment after Done (see the Apps tab).
    settlePicker(napList, () => {
      const { added, dropped } = closeNapAdd(list);
      const running = peekNap();
      refreshPicks();
      if (!running) return;
      const parts = [
        added > 0 ? `${added === 1 ? 'One more' : `${added} more`} asleep until ${timeOf(running.end)}.` : null,
        dropped ? 'Anything you took off stays asleep until the session ends.' : null,
      ].filter(Boolean);
      if (parts.length) refuse(parts.join(' '));
    });
  };
  useEffect(() => {
    if (!wantsAdd.current || !nap) return;
    wantsAdd.current = false;
    addApps();
    // Once, when the running nap is first found.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nap]);

  const lengthOut = useAnimatedStyle(() => {
    const p = span(swap.value, 0, 260);
    return { opacity: 1 - p, transform: [{ translateY: 10 * p }] };
  });
  const clockIn = useAnimatedStyle(() => {
    const p = span(swap.value, 120, 380);
    return { opacity: p, transform: [{ translateY: -10 * (1 - p) + GATHER * span(swap.value, 140, 660) }] };
  });
  // The time left and its "until" line close in on the bar (user 2026-11-28: the ruler's tall
  // row left them floating apart), the room going above and below the three.
  const untilIn = useAnimatedStyle(() => ({ transform: [{ translateY: -GATHER * span(swap.value, 140, 660) }] }));
  const ticksOut = useAnimatedStyle(() => ({ opacity: 1 - span(swap.value, 0, 260) }));
  // The bar draws out from the middle, where the ruler's mark was.
  const barIn = useAnimatedStyle(() => {
    const p = span(swap.value, 140, 660);
    return { opacity: Math.min(1, p * 4), transform: [{ scaleX: p }] };
  });
  const holdOut = useAnimatedStyle(() => ({ opacity: 1 - span(swap.value, 260, 680) }));
  const doneIn = useAnimatedStyle(() => {
    const p = span(swap.value, 480, 780);
    return { opacity: p, transform: [{ translateY: 5 * (1 - p) }] };
  });
  const asleepList = nap?.list ?? list;

  // A nap running while access is off: ask again, and the shields come back (`restoreBlocks`).
  const turnAccessOn = async () => {
    haptic.tap();
    await askAccessAgain();
    recheckProtection();
  };

  return (
    <View style={styles.sheet}>
      {/* Laid out like the user's reference (TIDE's focus card, 2026-10-08): his line as the
          title, the time over a ruler, the choice, and one white hold button. In the app's
          colours on liquid glass. Started, the same pieces turn into the running nap in place
          (user 2026-11-28), so the sheet keeps its size: the length becomes the time left, the
          ruler a progress bar, the choice what's asleep with an Add button, and the hold Done. */}
      <Animated.View key={shown} entering={FadeIn.duration(300)}>
        <Voice text={nap && !napProtected ? "I can’t confirm they’re asleep." : LINES[shown]} />
      </Animated.View>

      <View style={styles.length}>
        <View
          style={styles.valueSlot}
          accessible={!!nap}
          accessibilityLabel={nap ? `${spokenLeft(left)} left. ${napStatus}.` : undefined}
          accessibilityElementsHidden={!nap}
          importantForAccessibility={nap ? 'yes' : 'no-hide-descendants'}
        >
          <Animated.View style={[styles.valueLayer, lengthOut]}>
            <Text style={styles.lengthValue} maxFontSizeMultiplier={1.2}>
              {lengthLabel(length)}
            </Text>
          </Animated.View>
          {/* The time left, each digit rolling down as it goes (nap-countdown.ios.tsx). */}
          <Animated.View style={[styles.valueLayer, clockIn]}>
            <NapCountdown text={clock(nap ? left : length * 60)} seconds={Math.ceil(nap ? left : length * 60)} />
          </Animated.View>
        </View>
        <View style={styles.rulerSlot}>
          <Animated.View
            style={ticksOut}
            pointerEvents={nap ? 'none' : 'auto'}
            accessibilityElementsHidden={!!nap}
            importantForAccessibility={nap ? 'no-hide-descendants' : 'auto'}
          >
            <LengthRuler
              value={length}
              onChange={changeLength}
              valueText={`${lengthLabel(length)}, apps asleep until ${timeOf(now + length * 60_000)}`}
            />
          </Animated.View>
          {/* As long as the Add button's edges below it, so the two line up. */}
          <Animated.View pointerEvents="none" style={[styles.bar, barIn]}>
            <View style={[styles.barFill, { width: `${Math.min(1, Math.max(0, done)) * 100}%` }]} />
          </Animated.View>
        </View>
      </View>

      <Animated.View style={[styles.until, untilIn]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <SymbolView name={sym('moon.zzz.fill', 'bedtime')} size={13} tintColor={INK2} />
        <Text style={styles.untilText} numberOfLines={1}>
          {until}
        </Text>
      </Animated.View>

      {/* TIDE's split row (user's reference, 2026-10-08), which turns into what's asleep and an
          Add button once started (nap-row.tsx). Taking apps off waits for the end (nap-add.ts). */}
      <NapRow
        t={swap}
        napping={nap !== null}
        list={asleepList}
        picksDetail={list === 'block' ? (picks ? countPicks(picks) : 'None yet') : 'Just this session'}
        asleepTitle={asleepList === 'night' ? 'Bedtime apps' : 'Your picks'}
        asleepDetail={
          nap && !napProtected ? 'Protection is off' : asleepList === 'night' ? 'Asleep now' : `${picks ? countPicks(picks) : 'Your picks'} asleep`
        }
        onChoose={choose}
        onPickAgain={pickApps}
        onAdd={addApps}
      />

      {/* Held, not tapped (user's ask): the fill sweeps across and he's tucked in at the end.
          Swiping the sheet down is the cancel. Started, its fill lifts off a white Done.
          No way to wake him early from here (user, October 16, 2026): never nudge anyone out of a nap. */}
      <View style={styles.holdSlot}>
        <Pressable
          onPress={() => {
            haptic.tap();
            closeSleepSheet();
          }}
          disabled={!nap}
          accessibilityRole="button"
          accessibilityLabel="Done"
          accessibilityElementsHidden={!nap}
          importantForAccessibility={nap ? 'yes' : 'no-hide-descendants'}
          style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
        >
          <Animated.Text style={[APP_FONT, styles.buttonLabel, doneIn]} numberOfLines={1}>
            Done
          </Animated.Text>
        </Pressable>
        <Animated.View
          style={[StyleSheet.absoluteFill, holdOut]}
          pointerEvents={nap ? 'none' : 'auto'}
          accessibilityElementsHidden={!!nap}
          importantForAccessibility={nap ? 'no-hide-descendants' : 'auto'}
        >
          <HoldButton
            key={holdKey}
            label="Hold to tuck him in"
            symbol="moon.zzz.fill"
            duration={1200}
            disabled={starting || !!nap}
            color={Nocturne.cta}
            // Glassy night sky, like the sky behind the moon, over the whole pill (user, October 12, 2026),
            // in the worn moon's colours.
            fillTopColor={fill.top}
            fillColor={fill.bottom}
            textColor={Nocturne.onCta}
            filledTextColor={Nocturne.text}
            onComplete={start}
            style={styles.hold}
          />
        </Animated.View>
      </View>
      {/* A nap running while access is off, or access off before one: the one way to Apple's
          prompt, so it says Continue (App Review 5.1.1(iv), 2026-11-16). */}
      {nap && !napProtected ? <TextButton label="Continue" onPress={turnAccessOn} /> : null}
      {!nap && accessOff ? <TextButton label="Continue" onPress={turnAccessOn} /> : null}
      {/* Never imply protection is on when it isn't (GAME_PLAN, "Reliability"). */}
      {notice && <Text style={styles.notice}>{notice}</Text>}

      {nap ? <NapClock side={side} progress={done} left={left} until={napStatus} /> : null}

      {adding && nap && (
        <ScreenTimePicker
          list={adding}
          header="Add to this session"
          footer={`They sleep until ${timeOf(nap.end)}. Taking one off waits until the session ends.`}
          onClose={() => addClosed(adding)}
        />
      )}

      {picking && (
        <ScreenTimePicker
          list="block"
          onPicked={refreshPicks}
          onClose={() => {
            setPicking(false);
            refreshPicks();
            // The library saves the picks a moment after Done (see the Apps tab).
            settlePicker('block', refreshPicks);
          }}
        />
      )}
    </View>
  );
}

/** His line in the display font. `*word*` is set in italic for emphasis. */
function Voice({ text }: { text: string }) {
  const parts = noOrphan(text).split('*');
  return (
    <Text style={styles.voice} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
      {parts.map((part, i) => (i % 2 ? <Text key={i} style={styles.emphasis}>{part}</Text> : part))}
    </Text>
  );
}

// The app's own colours on dark glass (theme/colors.ts, moonrise).
const INK = Nocturne.text;
const INK2 = Nocturne.text2;
const LINE = 'rgba(255, 255, 255, 0.12)';
/** How far the running nap's time and "until" line each move in towards the bar, in points. */
const GATHER = 10;

const styles = StyleSheet.create({
  // Sized to its contents inside the card (sleep-sheet.tsx). The side padding matches the
  // card's bottom padding, so the button's round ends sit concentric with its corners.
  sheet: { paddingHorizontal: SHEET_PADDING, paddingTop: Space.m, gap: Space.xl },
  pressed: { opacity: 0.7 },
  // His line in the title's place, in his voice.
  voice: {
    ...DisplayFont,
    color: INK,
    fontSize: 19,
    lineHeight: 24,
    textAlign: 'center',
    marginTop: Space.xs,
  },
  emphasis: { fontStyle: 'italic' },

  length: { alignItems: 'center', gap: Space.m, marginTop: Space.s },
  // The length and the time left share one line, one over the other.
  valueSlot: { alignSelf: 'stretch', height: 46 },
  valueLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  lengthValue: { color: INK, fontSize: 40, lineHeight: 46, fontWeight: '500', fontVariant: ['tabular-nums'] },
  // The ruler's row, which the progress bar takes over. The bar's ends sit 4 pt in, where the
  // row's Add button ends (user 2026-11-28: "the exact same length").
  rulerSlot: { alignSelf: 'stretch', height: 36 },
  bar: { position: 'absolute', left: 4, right: 4, top: 15, height: 6, borderRadius: 3, backgroundColor: LINE, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3, backgroundColor: Nocturne.cta },
  until: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: -Space.m },
  untilText: { ...Type.caption, fontWeight: '500', color: INK2 },

  // The hold button over a white Done: the same 56 pt either way.
  holdSlot: { height: 56, marginTop: Space.xs },
  hold: { height: 56 },
  doneButton: { flex: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: Nocturne.cta },
  buttonLabel: { color: Nocturne.onCta, fontSize: 17, fontWeight: '600' },
  notice: { ...Type.caption, color: INK2, textAlign: 'center' },
});
