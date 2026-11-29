'use no memo';
// Reads the App Group stores during render (routine, passes, limits…), which change outside
// React. The React Compiler would cache those reads from the first render (Home mounts under
// onboarding before a routine exists, and showed the defaults after), so it stays out here.

import { useRouter } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from 'react';
import { Alert, AppState, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, useReducedMotion, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppPickerSheet, PICKER_HEADER } from '@/components/app-picker';
import { MoonSurface } from '@/components/moon-surface';
import type { TextMotion } from '@/components/motion';
import { MOON_SHOWS_FROM, moonSink, NightSky, QUIZ_RISE_MS, quizContentTop } from '@/components/night-sky';
import { ScreenTimePicker } from '@/components/screen-time-picker';
import LocStage from '@/features/home/loc-stage';
import { useCompact } from '@/hooks/use-compact';
import { isPickerSettling, settlePicker } from '@/features/apps/picker-settle';
import {
  answerFor,
  registerProperties,
  setPersonProperties,
  SUPER_QUESTIONS,
  track,
} from '@/lib/analytics';
import { armTonight, type ArmResult } from '@/lib/arm';
import { armIfPaid } from '@/hooks/use-app-start';
import { settleSubscription } from '@/lib/lock-controller';
import { setAlarmOn, setAlarmSound } from '@/lib/alarm/controller';
import { stopAlarmPreview } from '@/lib/alarm/preview';
import { askForNotifications, getNotificationPermission, rescheduleNotifications, type NotificationPermission } from '@/lib/notifications';
import { isPurchasePending, markPurchasePending, takePendingApproval } from '@/lib/pending-purchase';
import { methodInUse } from '@/lib/scan-code';
import { PlacePick } from '@/features/place/place-pick';
import { ScanScreen } from '@/features/scan/scan-screen';
import { printCode } from '@/features/scan/print-code';
import { draftQrData, getScanCode, notePrinted, type ScanCode } from '@/lib/scan';
import {
  getOffers,
  isEntitled,
  canSkipPaywall,
  skipPaywall,
  EXIT_OFFER_LIVE,
  isExitArm,
  isPurchasing,
  onEntitled,
  purchase,
  resolveExitArm,
  restore,
  type Offers,
  type PurchaseResult,
  type PurchaseTarget,
  currentTrialEnd,
  trialEndsAt,
} from '@/lib/purchases';
import { getPendingRoutine, getRoutine, hasRoutine, nextNightOn, nightAt, toLockSettings } from '@/lib/routine';
import { nightsAround } from '@/lib/lock-state';
import {
  getAccess,
  isScreenTimeAvailable,
  requestAccess,
  selectionSize,
  type ScreenTimeAccess,
  type SelectionId,
} from '@/lib/screen-time';
import { Nocturne } from '@/theme';

import { firstEnabledNight } from './schedule-copy';
import { chaptersFor, initialAnswers, isNewYearWeek, PAINS, type Answers, type ExitOffer, type Pain, type StepId } from './content';
import { estimate, isInsideBedtime } from './estimate';
import { methodAccessFor, methodAccessPending, requestMethodAccess } from './method-access';
import { checkMotion, requestMotion, type MotionAccess } from './motion';
import { canGoBack, currentStep, isStep, moonQuizFor, navigate, startNav, stepsFor } from './navigation';
import { closeNightPicker, openNightPicker } from './night-picker';
import {
  markExitOfferShown,
  saveSetup,
  saveTrialReminder,
  savedQuizAnswers,
  setPaywallOpen,
  wasClosedAtPaywall,
  wasExitOfferShown,
} from './setup';
import { SimulatedPrompt, type Simulated } from './simulated-prompt';
import { BUILD_EXIT_MS, BUILD_RISE_FIRST_MS, BuildFloor, moonBelow } from './screens/build-chapter';
import { REVEAL_EXIT_MS, REVEAL_MOON_MS, REVEAL_SKY_MS, RevealDark } from './screens/reveal-screen';
import { SleepDrop, useSleepDrop } from './sleep-drop';
import { morningWarnings, renderStep } from './steps';
import { OFFER_ARC_AT } from './offer-compare';
import { WelcomeHero } from './welcome-hero';
import { FooterEnter, OPENER_ENTER_AT_MS, OPENER_HOLD_MS, Shell, StepEnter, TopBar, useSwap, type Progress } from './ui';


const ADVANCE_AFTER_CHOICE_MS = 280;
/** How long a page has been still before the hidden Loc warms WebKit up: its words and answers are in by then. */
const WARM_LOC_AFTER_MS = 2500;
const WARM_LOC_DOM = {
  style: { width: 1, height: 1, backgroundColor: 'transparent' },
  scrollEnabled: false,
  bounces: false,
  contentInsetAdjustmentBehavior: 'never',
} as const;
/** How long the paywall waits before its X shows (user 2026-11-25: "after like 4 seconds"). */
const CLOSE_X_AFTER_MS = 4000;
/** The two paywall pages. Exit from either goes to `declined` instead of closing. */
const PAYWALL: StepId[] = ['offer', 'plans'];

/** Once any of these is reached the setup is complete, so leaving saves it (unarmed). */
const SETUP_DONE: StepId[] = ['commit', 'offer', 'plans', 'declined'];
/** The pages that only sell: skipped by someone who restored a subscription on `hello`. */
const QUIZ_ONLY: StepId[] = [
  'pain',
  'morning-minutes',
  'night-minutes',
  'night-feel',
  'worst-time',
  'nights-per-week',
  'found',
  'reveal',
  'build',
  'founder',
  'offer',
  'plans',
];

/**
 * The library saves Apple's picks about 0.1 s after Done, so counts read on close alone are
 * stale (see apps-list.tsx). Read them a beat later.
 */


/*
 * The quiz happens on the risen moon (`moonQuizFor`): it rises once at the first question and
 * stays up through the last, so it doesn't bob between screens, then sinks for the math.
 * `pain`, before the times, stays on the sunk moon.
 */

/** Text entrance per page (see motion.tsx). Anything not listed uses Word Drift. */
const MOTION: Partial<Record<StepId, TextMotion>> = {
};

// Plausible answers for jumping straight to a later screen with `?step=`.
const PREVIEW_ANSWERS: Partial<Answers> = {
  nightFeel: 'one-more',
  worstTime: 'night',
  nightMinutes: 60,
  morningMinutes: 20,
  nightsPerWeek: 7,
  scrollDays: [0, 1, 2, 3, 4, 5, 6],
  found: 'tiktok',
  method: 'dance',
  alarm: 'firebell',
  apps: ['TikTok', 'Instagram', 'YouTube'],
};

/**
 * The onboarding preview's edge cases (features/dev/onboarding-preview, Tree view): answers laid
 * over PREVIEW_ANSWERS (`null` clears one, e.g. skipped minutes), the store failing, Screen Time
 * refused. Review builds only (app/onboarding.tsx).
 */
export type PreviewEdge = {
  answers?: { [K in keyof Answers]?: Answers[K] | null };
  offersFail?: boolean;
  screenTimeRefused?: boolean;
};

function withoutNulls(answers: PreviewEdge['answers']): Partial<Answers> {
  if (!answers) return {};
  return Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v ?? undefined])) as Partial<Answers>;
}

/** Head start so a chapter's bar never opens empty (endowed progress). */
const PROGRESS_START = 0.12;
/** The first chapter opens well under way: its first page shows 40% (user, 2026-10-26). */
const FIRST_CHAPTER_START = 0.25;

/** Which chapter of their branch and how far into it, or null on screens that hide the bar. */
function progressFor(step: StepId, pain: Pain | undefined): Progress | null {
  const chapters = chaptersFor(pain);
  const chapter = chapters.findIndex((steps) => steps.includes(step));
  if (chapter < 0) return null;
  const steps = chapters[chapter];
  const done = (steps.indexOf(step) + 1) / steps.length;
  const start = chapter === 0 ? FIRST_CHAPTER_START : PROGRESS_START;
  return { chapter, value: start + (1 - start) * done, chapters: chapters.length };
}

/**
 * The onboarding as a stack of steps. navigation.ts has the rules for moving (next, back,
 * edit and return); this file runs them, owns the paywall exit and every call out to iOS
 * and the store; steps.tsx owns what each step shows.
 *
 * On an iPhone the prompts are real: Screen Time access, Apple's app picker, the purchase,
 * arming tonight and Motion & Fitness. Off iOS (the web preview) Screen Time doesn't exist,
 * so those stand-ins remain (`simulate`), and the store is the dev stub in purchases.ts.
 */
/** Steps whose button waits for the payoff (B6), and the most it ever waits. */
const PAYOFF_STEPS: StepId[] = ['reveal', 'tomorrow'];
// The night branch's demo opens on the night first, so its payoff comes ~2.4 s later.
const PAYOFF_BACKSTOP_MS = 15000;

export function OnboardingFlow({
  initialStep,
  exitOffer,
  resumeAtPaywall = false,
  newYear: previewNewYear = false,
  pain: previewPain,
  showPaywall = false,
  asStore = false,
  preview,
}: {
  initialStep?: string;
  exitOffer?: string;
  /** Review only: start a `?step=` jump inside this branch (`?pain=night`). */
  pain?: string;
  /** Review only: the New Year week copy on any date. */
  newYear?: boolean;
  /** Open on the offer with the saved setup's times and method, skipping the quiz. */
  resumeAtPaywall?: boolean;
  /** Review only (You → Redo onboarding): show the paywall even when already subscribed. */
  showPaywall?: boolean;
  /** Review tools (`?store=1`): the paywall acts as the App Store build's, no Exit or skip, so the X and the offer can be tried. */
  asStore?: boolean;
  /** Review only: the onboarding preview's edge cases (its Tree view). */
  preview?: PreviewEdge;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const screenTimeHere = isScreenTimeAvailable();
  const [nav, dispatch] = useReducer(navigate, null, () => {
    if (resumeAtPaywall) {
      // A Routine edit still waiting for bedtime is the one to keep, not the one it replaces.
      const saved = getPendingRoutine()?.routine ?? getRoutine();
      // The quiz answers too, or the paywall's headline treats everyone as a light user (B5).
      return startNav('offer', {
        ...initialAnswers,
        ...savedQuizAnswers(),
        bedtime: saved.bedtime,
        wake: saved.morningStart,
        method: saved.method,
      });
    }
    const jump = isStep(initialStep) ? initialStep : 'hello';
    const pain = PAINS.find((p) => p === previewPain);
    return startNav(jump, {
      ...initialAnswers,
      ...(jump !== 'hello' ? PREVIEW_ANSWERS : {}),
      ...(pain && jump !== 'hello' && jump !== 'pain' ? { pain } : {}),
      ...withoutNulls(preview?.answers),
    });
  });
  const { history, answers, returnTo } = nav;
  // Opened over the tabs (You → Redo onboarding), Home stays mounted and its tab may have sunk the
  // moon out of sight, which the intro's moon then dropped into at the hand-off. Unsunk while
  // the flow is up; back to the tab's on the way out.
  useEffect(() => {
    const tabs = moonSink.get();
    moonSink.set(0);
    return () => moonSink.set(tabs);
  }, []);
  const [simulated, setSimulated] = useState<Simulated | null>(null);

  const step = currentStep(nav);
  const numbers = useMemo(
    () =>
      estimate({
        nightMinutes: answers.nightMinutes ?? 0,
        morningMinutes: answers.morningMinutes ?? 0,
        // 0 only comes from clearing every day and skipping (Continue needs a day), so it counts as skipped.
        nightsPerWeek: answers.nightsPerWeek || 7,
        bedtime: answers.bedtime,
        wake: answers.wake,
        // Only the reveal's lifetime number reads it (`age`); a skip leaves the number a year.
        age: answers.age,
        // Every branch asks both; skipping both leaves no number of theirs to show.
        skipped: answers.nightMinutes === undefined && answers.morningMinutes === undefined,
      }),
    [answers],
  );

  // Onboarding inside their own bedtime window, e.g. at 12:40 AM: they're in bed.
  const lateNight = isInsideBedtime(answers.bedtime, answers.wake);
  // Fixed for the visit, so the copy can't change mid-flow at midnight on January 9.
  const [newYear] = useState(() => previewNewYear || isNewYearWeek());

  const simulate = (message: string, then: () => void) => setSimulated({ message, then });
  /** A native alert on iOS; the preview's stand-in on the web, where `Alert` does nothing. */
  const say = (title: string, message: string, then?: () => void) => {
    if (Platform.OS === 'ios') Alert.alert(title, message, [{ text: 'OK', onPress: then }]);
    else simulate(`${title}. ${message}`, then ?? (() => {}));
  };

  /* The store. Prices load at once, so they're ready by the paywall. */
  const [offers, setOffers] = useState<Offers | null>(null);
  const [offersFailed, setOffersFailed] = useState(false);
  const fetchOffers = useCallback(() => {
    // The preview's "store didn't answer" case.
    (preview?.offersFail ? Promise.reject(new Error('preview')) : getOffers()).then(
      (loaded) => {
        setOffers(loaded);
        setOffersFailed(false);
      },
      () => {
        setOffersFailed(true);
        track('offers_failed', {});
      },
    );
  }, [preview?.offersFail]);
  useEffect(fetchOffers, [fetchOffers]);
  const retryOffers = () => {
    setOffersFailed(false);
    fetchOffers();
  };
  // B10: a failure minutes ago (say, a flaky network at `hello`) mustn't greet them at the
  // paywall. Ask again on reaching a money screen without prices, and on coming back to the app.
  // Quietly: the failure stays on screen until prices arrive, so nothing flickers.
  const refetchIfFailed = useEffectEvent(() => {
    if (offersFailed && offers === null) fetchOffers();
  });
  const onMoneyStep = PAYWALL.includes(step) || step === 'declined';
  useEffect(() => {
    if (onMoneyStep) refetchIfFailed();
  }, [onMoneyStep]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refetchIfFailed();
    });
    return () => sub.remove();
  }, []);
  const [entitled, setEntitled] = useState(false);
  useEffect(() => {
    // A `?store=1` preview is always a stranger who hasn't paid, whatever this browser bought while testing.
    if (!showPaywall && !asStore) isEntitled().then(setEntitled, () => {});
  }, []);
  const [busy, setBusy] = useState(false);
  /** Bought or restored in this session (`finishSetup`). */
  const [finished, setFinished] = useState(false);
  const [flowActive] = useState(() => new Set(['active']));
  useEffect(() => {
    flowActive.add('active');
    return () => { flowActive.delete('active'); };
  }, [flowActive]);

  // The exit offer shows once per install, so rerunning onboarding can't farm it.
  // A `?store=1` preview can be reloaded to try it again.
  const [offerShownBefore] = useState(() => !asStore && wasExitOfferShown());
  // Set once `declined` shows (Back from it mustn't bring it round again) or a purchase is
  // waiting for approval (no half price right after asking a parent for full price).
  const [noMoreExitOffer, setNoMoreExitOffer] = useState(() => isPurchasePending());
  // Ask to Buy: bought, waiting on a parent. The one unpaid first run that can be left (`canLeave`).
  const [awaitingApproval, setAwaitingApproval] = useState(() => isPurchasePending());
  const requestedArm = isExitArm(exitOffer) ? exitOffer : undefined;
  // Off in 1.0 (`EXIT_OFFER_LIVE`); the review tools' `?exit=` still previews each arm.
  const liveArm = requestedArm ?? (EXIT_OFFER_LIVE && offers ? offers.exitArm : 'none');
  const exitArm: ExitOffer = !offers || offerShownBefore ? 'none' : resolveExitArm(liveArm, offers);

  /*
   * Analytics (docs/ANALYTICS.md): a view per step, how long the previous one stayed open,
   * and the answer it collected. Going Back answers nothing.
   */
  const [rerun] = useState(hasRoutine);
  // A first run saves its setup on reaching `commit`, so closing the app at the paywall (swiped
  // away, not the X) keeps it and the next launch opens on the paywall (`useAppStart`). Going
  // back and coming forward again saves what they changed. Not for a review jump (`?step=`).
  const reachedSetup = history.some((s) => SETUP_DONE.includes(s));
  const saveAtPaywall = useEffectEvent(() => {
    if (rerun || finished || !flowActive.has('active') || (isStep(initialStep) && initialStep !== 'hello')) return;
    saveSetup(answers);
    setPaywallOpen(true);
  });
  // Again on each page after that: back on `commit` from changing a time, the method or the apps
  // there, so a kill at the paywall keeps the change (user 2026-10-29).
  useEffect(() => {
    if (reachedSetup) saveAtPaywall();
  }, [reachedSetup, step]);
  const lastView = useRef<{ step: StepId; at: number } | null>(null);
  const wentBack = useRef(false);
  const stepShown = useEffectEvent(() => {
    const before = lastView.current;
    const now = Date.now();
    if (!before) track('onboarding_started', { rerun, entry_step: step });
    else if (!wentBack.current) {
      const given = answerFor(before.step, answers);
      if (given) {
        track('onboarding_answered', given);
        const property = { [`onboarding_${given.question}`]: given.answer };
        setPersonProperties(property);
        if (SUPER_QUESTIONS.has(given.question)) registerProperties(property);
      }
    }
    wentBack.current = false;
    lastView.current = { step, at: now };
    track('onboarding_step_viewed', {
      step,
      // Its place in this visit's branch, so a funnel sorted by it runs in the order seen.
      step_index: stepsFor(answers.pain).indexOf(step),
      depth: history.length,
      editing: returnTo !== null,
      previous_step: before?.step ?? null,
      ms_on_previous: before ? now - before.at : null,
    });
    if (PAYWALL.includes(step) || step === 'declined') {
      track('paywall_viewed', {
        page: step,
        // Before the offers load the arm isn't known yet; `none` would skew the arm split.
        exit_arm: offers || offerShownBefore ? exitArm : null,
        prices_loaded: offers !== null,
        // `declined` sells the exit offer, whose trial can differ (14 days on `longer-trial`).
        trial_days:
          step === 'declined'
            ? exitArm === 'none'
              ? null
              : (offers?.exitOffers[exitArm]?.trialDays ?? null)
            : (offers?.annual.trialDays ?? null),
      });
    }
  });
  useEffect(() => {
    stepShown();
  }, [step, history.length]);

  // navigation.ts has the rules; this adds the side effects.
  const go = (to: StepId) => {
    if (to === 'declined') {
      markExitOfferShown();
      setNoMoreExitOffer(true);
    }
    dispatch({ type: 'go', to });
  };
  const [restored, setRestored] = useState(false);
  // Restored on the first screen: only the setup, none of the quiz (user 2026-10-29), so
  // bedtime, the alarm, the method, tomorrow, access, the apps, then the card and arming.
  const next = () => dispatch({ type: 'next', at: history.length, visit: nav.visit, ...(restored && { skip: QUIZ_ONLY }) });
  const edit = (to: StepId) => dispatch({ type: 'edit', to });
  const back = canGoBack(nav)
    ? () => {
        cancelAdvance();
        wentBack.current = true;
        dispatch({ type: 'back' });
      }
    : undefined;
  const exit = () => {
    flowActive.delete('active');
    setPaywallOpen(false);
    // The declined path (ONBOARDING_CONVERSION): keep the setup, arm nothing. After a purchase
    // the history was reset to `armed`, and `finishSetup` has saved it already.
    const setupDone = history.some((s) => SETUP_DONE.includes(s));
    if (setupDone && !finished) saveSetup(answers);
    track('onboarding_exited', {
      step,
      depth: history.length,
      setup_saved: finished || setupDone,
      saw_paywall: finished || history.some((s) => PAYWALL.includes(s)),
    });
    // Leaving unpaid: what's gated on a subscription (always list, limits, Block now) stands
    // down now, not at the next foreground.
    armIfPaid();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  // After `tomorrow`, a scan code or a place gets its page (user, 2026-10-26). A code is a
  // real onboarding page (`scan-code`): the sky, centred, the page motion and Skip for now.
  // Its button opens the camera over the flow. A place opens the map picker, drawn inside the
  // flow under its own back and chapter bar. Saved moves on; back without one stays put.
  const [settingUp, setSettingUp] = useState<'place' | 'scan' | null>(null);
  // Will setting up this wake-up way (the scanner, the place picker) open on iOS's camera or location
  // prompt? Read fresh for the method picked and after each setup closes. Until it's known, assume
  // yes: the button then says Continue (App Review 5.1.1(iv)).
  const [setupAsks, setSetupAsks] = useState(screenTimeHere);
  useEffect(() => {
    if (!screenTimeHere || settingUp) return;
    let live = true;
    methodAccessPending(answers.method ?? 'steps').then(
      (pending) => live && setSetupAsks(pending),
      () => live && setSetupAsks(false),
    );
    return () => {
      live = false;
    };
  }, [answers.method, settingUp]);
  const setUpMethod = () => (answers.method === 'place' ? setSettingUp('place') : go('scan-code'));
  // A code counts as set up once printed (`notePrinted`), so the camera moves on only when it
  // saved a scan: backing out to print again stays on the page (user 2026-10-29).
  const [scanMark, setScanMark] = useState<number | undefined>(undefined);
  const setUpClosed = () => {
    const scanned = settingUp !== 'scan' || getScanCode()?.registeredAt !== scanMark;
    setSettingUp(null);
    if (scanned && (step === 'tomorrow' || step === 'scan-code') && answers.method && methodInUse(answers.method) === answers.method) next();
  };
  // The code on `scan-code`: the one already printed, or a new one that stays for this visit.
  const [scanSource, setScanSource] = useState<ScanCode['kind']>(() => getScanCode()?.kind ?? 'barcode');
  const [scanQr] = useState(() => {
    const code = getScanCode();
    return code?.kind === 'qr' ? code.data : draftQrData();
  });
  // Printed once the print sheet closes, however it closed, so a cancelled print can still scan.
  const [scanPrinted, setScanPrinted] = useState(() => getScanCode()?.kind === 'qr');
  const [printing, setPrinting] = useState(false);
  const printScanCode = () => {
    if (printing) return;
    setPrinting(true);
    printCode(scanQr).then((done) => {
      setPrinting(false);
      setScanPrinted(true);
      // Printed is set up (user 2026-10-29); scanning it next still confirms the camera reads it.
      if (done) notePrinted(scanQr);
    });
  };
  /** `armed` with every night off: done here, on to the Routine tab to turn one on. */
  const leaveForRoutine = () => {
    exit();
    router.navigate('/routine');
  };
  // Leaving the paywall lands on one honest "Fair." screen, once (unless the test arm has
  // no offer). A second exit really exits.
  // Free testing (preview and dev builds): the paywall's X goes into the app subscribed, with
  // nothing bought (`skipPaywall`, user 2026-11-05), so the whole paywall can be seen and passed.
  const skipForTesting = async () => {
    if (busy || isPurchasing()) return;
    setBusy(true);
    await skipPaywall().catch(() => {});
    setBusy(false);
    setTrialEnds(null);
    finishLatest.get('complete')!('entitled');
  };
  const leave = onMoneyStep && canSkipPaywall()
    ? skipForTesting
    : PAYWALL.includes(step) && exitArm !== 'none' && !noMoreExitOffer ? () => go('declined') : exit;
  // A first run has no Exit until it's paid (user 2026-11-11: the paywall is a hard one, and an Exit
  // on it read as a testing leftover). It can be left once bought, or while a purchase waits for a
  // parent's approval (nothing more to do here). Dev builds can always leave too, to get between
  // onboarding and the tabs while working on either.
  // Free-testing builds (preview, dev) keep the paywall's Exit: it's how they get in with nothing bought (`skipForTesting`).
  // Store builds: no Exit until they've paid (user 2026-11-21: "it should never show exit"). A rerun
  // used to count, and reopening at the paywall after closing the app reads as one (the setup was
  // saved), which let a real unpaid TikTok install straight into the app. Subscribed reruns (See
  // plans, Redo setup) still leave via `entitled`.
  const canLeave = asStore ? finished || entitled || awaitingApproval : __DEV__ || finished || entitled || awaitingApproval || (onMoneyStep && canSkipPaywall());

  /*
   * The exit offer (docs/EXIT_OFFER_MOBBIN.md, user 2026-11-25). An unpaid first run can't leave,
   * but the paywall gets an X CLOSE_X_AFTER_MS after it opens, and the X leads only to the
   * one-time offer (half price, 7 days free). The offer's own X goes back to the plans. Shown once
   * per install either way (`go('declined')` marks it), so it's never a loop.
   */
  const offerOnClose = PAYWALL.includes(step) && exitArm !== 'none' && !noMoreExitOffer;
  const [closeXReady, setCloseXReady] = useState(false);
  useEffect(() => {
    if (!onMoneyStep || closeXReady) return;
    const t = setTimeout(() => setCloseXReady(true), CLOSE_X_AFTER_MS);
    return () => clearTimeout(t);
  }, [onMoneyStep, closeXReady]);
  const closeX = offerOnClose && closeXReady ? () => go('declined') : undefined;
  // Most who don't buy swipe home from the plans (docs/PAYWALL_DROPOFF_2026-11-24.md) and never touch
  // the X. Coming back to the app after that, or a launch that reopens the paywall they closed the
  // app on, opens the offer instead.
  const unpaid = !finished && !entitled && !awaitingApproval;
  const [reopenedAtPaywall] = useState(() => resumeAtPaywall && wasClosedAtPaywall());
  const offerOnReturn = useEffectEvent(() => {
    if (unpaid && offerOnClose && !busy && !isPurchasing()) go('declined');
  });
  useEffect(() => {
    let away = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      else if (state === 'active' && away) {
        away = false;
        offerOnReturn();
      }
    });
    return () => sub.remove();
  }, []);
  // Once the prices are in (the offer needs them), a beat after the paywall has drawn.
  useEffect(() => {
    if (!reopenedAtPaywall || !offerOnClose) return;
    const t = setTimeout(offerOnReturn, 600);
    return () => clearTimeout(t);
  }, [reopenedAtPaywall, offerOnClose]);
  const set = <K extends keyof Answers>(key: K, value: Answers[K]) => dispatch({ type: 'set', answers: { [key]: value } as Partial<Answers> });
  // A second tap during the short advance delay must not skip a screen, and Back cancels it.
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAdvance = () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };
  useEffect(() => cancelAdvance, []);
  const advanceOnce = (to: () => void) => {
    if (advanceTimer.current) return;
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      to();
    }, ADVANCE_AFTER_CHOICE_MS);
  };
  const choose = <K extends keyof Answers>(key: K) => (value: Answers[K]) => {
    set(key, value);
    advanceOnce(next);
  };

  /* Screen Time access, asked from the apps page's button (no page of its own, user 2026-11-05):
     Apple's prompt, then Face ID or the passcode, then whatever the button was doing. */
  const [screenTime, setScreenTime] = useState<'idle' | 'asking' | 'refused'>(preview?.screenTimeRefused ? 'refused' : 'idle');
  /** What the button was doing when access was asked, so Try again carries on with it. */
  const afterAccess = useRef<() => void>(() => {});
  const askScreenTime = async (then: () => void) => {
    afterAccess.current = then;
    if (!screenTimeHere) {
      simulate('iOS asks for Screen Time access here. The web preview has no Screen Time.', then);
      return;
    }
    if (getAccess() !== 'approved') {
      setScreenTime('asking');
      let access: ScreenTimeAccess;
      try {
        access = await requestAccess();
      } catch {
        // The library throws when someone taps Don't Allow or cancels the passcode.
        access = getAccess();
      }
      if (access !== 'approved') {
        track('screen_time_access', { result: 'denied' });
        setScreenTime('refused');
        return;
      }
      track('screen_time_access', { result: 'granted' });
    }
    setScreenTime('idle');
    then();
  };
  const retryScreenTime = () => askScreenTime(afterAccess.current);
  /** On without access or apps: `armed` asks for both after the purchase. */
  const setUpLater = () => {
    setScreenTime('idle');
    next();
  };

  /* Apple's picker for the night list (the preview's stand-in off iOS). */
  const [picks, setPicks] = useState(() => (screenTimeHere ? selectionSize('night') : 0));
  const [pickRevision, setPickRevision] = useState(0);
  // Which list the picker writes: the night list itself, or a draft of it while anything
  // holds the list (an armed night, Block now…), so removals wait for bedtime and still wake
  // (`openNightPicker`).
  const [pickerList, setPickerList] = useState<SelectionId | null>(null);
  const [previewPickerOpen, setPreviewPickerOpen] = useState(false);
  const openPicker = () => {
    if (isPickerSettling('night')) return;
    if (!screenTimeHere) {
      setPreviewPickerOpen(true);
      return;
    }
    // Apple's picker needs access first, so on a fresh install Add apps is where iOS asks.
    if (getAccess() !== 'approved') {
      askScreenTime(() => setPickerList(openNightPicker()));
      return;
    }
    setPickerList(openNightPicker());
  };
  const pickerClosed = (list: SelectionId) => {
    setPickerList(null);
    settlePicker('night', () => {
      closeNightPicker(list);
      setPicks(selectionSize('night'));
      setPickRevision((r) => r + 1);
      // Closed with nothing picked isn't a pick: a 0 would count as reaching this funnel step.
      const count = selectionSize('night');
      if (count > 0) track('apps_picked', { count });
      // Arming failed for want of apps: try again now there are some.
      if (step === 'armed') runArm();
    });
  };

  // "Put N to sleep": the picked icons fall into the moon and come back up asleep. Preview
  // only: on an iPhone the rows are native and the page just moves on.
  const { from: sleepFrom, pageStyle, onIconRef, rootRef, start: putToSleep, finish: wokeUp } = useSleepDrop(answers.apps, next);

  /* After purchase: arm tonight, then Motion & Fitness. */
  const [arm, setArm] = useState<ArmResult | { status: 'working' }>({ status: screenTimeHere ? 'working' : 'preview' });
  /** Bought and tonight set: iOS's prompts, then Home, with no page of its own (user 2026-11-05). */
  const [leaving, setLeaving] = useState(false);
  const runArm = async () => {
    setArm({ status: 'working' });
    const result = await armTonight();
    // Screen Time access still off: no page for it (user 2026-11-08). Home's own "Screen Time
    // access isn't on yet" asks for it, so it reads as the setting-tonight page while iOS's
    // other prompts come up, then Home.
    const noAccess = result.status === 'failed' && result.reason === 'no-access';
    setArm(noAccess ? { status: 'working' } : result);
    // Set, so there's nothing to show: iOS's prompts come up over this page, then Home
    // (`askAfterPurchase`). Only another failure or every night off has a page (`armed`).
    if (result.status === 'armed' || result.status === 'preview' || noAccess) setLeaving(true);
    else if (step !== 'armed') dispatch({ type: 'reset', to: 'armed' });
    // `saveSetup` planned before the night was armed, so it found no bedtime to warn about.
    if (result.status === 'armed') rescheduleNotifications().catch(() => {});
    track('night_armed', {
      status: result.status,
      reason: result.status === 'failed' ? result.reason : null,
      now: result.status === 'armed' && result.now,
    });
  };
  const retryArm = async () => {
    runArm();
  };
  /** A Restore found a subscription in this session, so finishing from `commit` is a restore. */
  /**
   * Saves the setup and arms. Only ever after a purchase or a restored subscription, or for
   * someone already subscribed when the flow opened (`entitled`: nothing was restored).
   */
  const finishSetup = (via: 'purchase' | 'restore' | 'entitled' = restored ? 'restore' : 'entitled') => {
    // A purchase that was waiting for approval ends here, reported (or not) by this flow: the
    // app-start check mustn't count it again as an approval after the paywall.
    takePendingApproval();
    setPaywallOpen(false);
    // Bought or restored: anything stood down (an earlier subscription ended) comes back.
    settleSubscription(true);
    // StoreKit can finish after this modal closes. Keep any Routine edits made since then;
    // a first setup lost through an external dismissal still needs to be saved once.
    if (!flowActive.has('active')) {
      if (!hasRoutine()) saveSetup(answers);
      // Not a Routine edit: leaving the paywall mid-purchase (its X stays live) already saved
      // the setup, and the reminder they left on must still follow this trial.
      saveTrialReminder(answers.remindTrial);
      armIfPaid();
      return;
    }
    saveSetup(answers);
    // Whatever was bought: a plan with no trial (monthly) just has no end to remind about.
    saveTrialReminder(answers.remindTrial);
    track('onboarding_completed', { via, depth: history.length });
    setFinished(true);
    setEntitled(true);
    // An approval or a restore has no offer to read the trial from: ask the store.
    currentTrialEnd()
      .then((end) => end && setTrialEnds(end))
      .catch(() => {});
    // Stays on this page while tonight is set; only a failure moves to `armed` (`runArm`).
    setBusy(true);
    runArm().finally(() => setBusy(false));
  };
  // When the trial bought just now ends, for `armed` to name the date.
  const [trialEnds, setTrialEnds] = useState<Date | null>(null);
  // A purchase may span Back and another edit. Complete with the latest committed answers.
  // Event-only holder, like SleepDrop's view map: read only when the store answers.
  const [latestAnswers] = useState(() => new Map([['value', answers]]));
  useEffect(() => { latestAnswers.set('value', answers); }, [answers, latestAnswers]);
  // The screen showing now, for an answer that arrives after they've moved on (restore).
  const [latestStep] = useState(() => new Map([['value', step]]));
  useEffect(() => { latestStep.set('value', step); }, [step, latestStep]);
  const [finishLatest] = useState(() => new Map([['complete', finishSetup]]));
  useEffect(() => { finishLatest.set('complete', finishSetup); });
  const buy = async (target: PurchaseTarget) => {
    // `busy` hasn't rendered yet for a tap in the same frame; its `cancelled` would open the
    // exit offer under Apple's sheet.
    if (busy || isPurchasing()) return;
    setBusy(true);
    track('purchase_started', { target, page: step });
    let result: PurchaseResult;
    try {
      result = await purchase(target);
    } catch {
      result = { status: 'failed', message: 'The App Store didn’t answer.' };
    }
    setBusy(false);
    track('purchase_result', { target, page: step, status: result.status });
    if (result.status === 'purchased') {
      const offer = target === 'annual' || target === 'monthly' ? offers?.[target] : offers?.exitOffers[target];
      setTrialEnds(offer?.trialDays ? trialEndsAt(offer.trialDays) : null);
      finishLatest.get('complete')!('purchase');
    } else if (result.status === 'pending') {
      // Waiting for a parent: never back to the paywall on the next launch.
      setPaywallOpen(false);
      if (!flowActive.has('active')) {
        if (!hasRoutine()) saveSetup(latestAnswers.get('value')!);
        saveTrialReminder(latestAnswers.get('value')!.remindTrial);
        markPurchasePending();
        return;
      }
      saveSetup(latestAnswers.get('value')!);
      // Kept now: an approval that lands after they've left only arms (`armIfPaid`), and the
      // reminder follows the store from there (`syncTrialEnd`) if this says they wanted it.
      saveTrialReminder(latestAnswers.get('value')!.remindTrial);
      markPurchasePending();
      setNoMoreExitOffer(true);
      setAwaitingApproval(true);
      say('Waiting for approval', 'Once the purchase is approved, open Locturne and I’ll set tonight. Nothing is asleep until then.');
    } else if (!flowActive.has('active')) {
      return;
    } else if (result.status === 'failed') {
      // Paid but not showing yet: Restore is the advice, not trying again.
      if (result.retry === false) say('Not showing yet', result.message);
      else say('That didn’t go through', `${result.message} Nothing was charged and nothing sleeps yet. Try again in a moment.`);
    }
    // Cancelled: they closed Apple's sheet. Closest to buying of anyone who leaves, so the one
    // exit offer shows here too (once per install, same as closing the paywall). Apple allows
    // one offer after a cancelled purchase, not a loop (ONBOARDING_OPTIMIZATION §5).
    else if (result.status === 'cancelled' && PAYWALL.includes(step) && exitArm !== 'none' && !noMoreExitOffer) {
      go('declined');
    }
  };
  const restorePurchases = async () => {
    // Same-frame double tap, as in `buy`: one restore, one alert.
    if (busy || isPurchasing()) return;
    setBusy(true);
    let found: boolean;
    try {
      found = (await restore()).entitled;
    } catch {
      setBusy(false);
      if (flowActive.has('active')) say('The App Store isn’t answering', 'Check your connection and try again.');
      return;
    }
    setBusy(false);
    if (!flowActive.has('active')) {
      if (found) {
        if (PAYWALL.includes(step) || step === 'declined') finishLatest.get('complete')!('restore');
        else {
          settleSubscription(true);
          armIfPaid();
        }
      }
      return;
    }
    setEntitled(found);
    if (found) setRestored(true);
    track('restore_result', { found, step });
    if (!found) {
      say('Nothing to restore', 'There’s no Locturne subscription on this Apple ID.');
      return;
    }
    if (PAYWALL.includes(step) || step === 'declined') {
      finishLatest.get('complete')!('restore');
      return;
    }
    // From the first screen: set up the nights, then arm without a paywall.
    // `step` is from the tap; they may have tapped on since. Only move them if still on `hello`
    // (`entitled` and `restored` are set, so wherever they are ends without a paywall).
    say('You’re subscribed', 'Just your nights and your wake-up, then I’ll arm them. No paywall.', () => {
      if (latestStep.get('value') === 'hello') go('bedtime');
    });
  };
  // A purchase waiting for Ask to Buy can be approved while the paywall is still open: move
  // on as if it had just gone through. Approved anywhere else in the flow (Back to `commit`,
  // or a relaunch that synced late), remember it so `commit` finishes instead of re-selling.
  const approvedLater = useEffectEvent(() => {
    setEntitled(true);
    setNoMoreExitOffer(true);
    if (!PAYWALL.includes(step) && step !== 'declined') return;
    // The insights start from `purchase_result = purchased`: an approval is one too.
    track('purchase_result', { target: 'approved', page: step, status: 'purchased' });
    finishSetup('purchase');
  });
  useEffect(() => onEntitled(approvedLater), []);
  // Whether iOS will still ask for the wake-up way's camera or location; the preview always plays it.
  const method = answers.method ?? 'steps';
  const [methodAsks, setMethodAsks] = useState(!screenTimeHere && methodAccessFor(method) !== null);
  const [motion, setMotion] = useState<MotionAccess | null>(null);
  /* After purchase, `armed` says what notifications and Motion are for, then asks for both. */
  // The web preview has neither prompt, so it starts as unasked and plays both stand-ins.
  const [notifications, setNotifications] = useState<NotificationPermission | null>(screenTimeHere ? null : 'undetermined');
  // What iOS has already answered, so `armed` only mentions the prompts that will really show.
  // Set once all three reads are back, so the asks after purchase only show what iOS will really ask.
  const [permissionsRead, setPermissionsRead] = useState(!screenTimeHere);
  const checkPermissions = useEffectEvent(() => {
    if (!screenTimeHere) return;
    Promise.allSettled([
      getNotificationPermission().then(setNotifications, () => setNotifications('denied')),
      motion === null ? checkMotion().then((m) => m && setMotion(m), () => {}) : null,
      methodAccessPending(method).then(setMethodAsks, () => setMethodAsks(false)),
    ]).then(() => setPermissionsRead(true));
  });
  useEffect(() => {
    if (step === 'armed' || leaving) checkPermissions();
  }, [step, leaving]);
  // Turned on from `armed`'s Open Settings: say so once they're back, as the wake
  // screens do. Only a yes counts, so a failed read can't hide the "it's off" row.
  const recheckMotion = useEffectEvent(() => {
    if (motion === 'denied') checkMotion().then((m) => m === 'granted' && setMotion(m), () => {});
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheckMotion();
    });
    return () => sub.remove();
  }, []);
  // A second tap while iOS's prompts are up would `next` twice.
  const [asking, setAsking] = useState(false);
  /**
   * Motion & Fitness, asked as they pick how they'll show they're up (user 2026-11-05: not after
   * the paywall): every method counts steps, Walk it off's or its walk-instead. Already answered,
   * it just goes on; the asks after purchase then skip it (`motion` is set).
   */
  const askMotion = async (then: () => void) => {
    if (asking) return;
    if (!screenTimeHere || motion !== null) return then();
    setAsking(true);
    try {
      const access = await requestMotion();
      setMotion(access);
      track('motion_access', { result: access });
    } catch {
      // Unanswered: asked again after purchase.
    } finally {
      setAsking(false);
    }
    then();
  };
  // The web preview's stand-in prompt shows once, like iOS's.
  const [alarmAsked, setAlarmAsked] = useState(false);
  /**
   * The alarm page's button (user 2026-11-29): a sound saves it and switches the alarm on, which
   * brings up iOS's alarm prompt (AlarmKit, or notifications before iOS 26). "Keep my own" leaves it
   * off. A refusal still goes on: the Routine's alarm row says how to turn it on later.
   */
  const askAlarm = async (then: () => void) => {
    if (asking) return;
    stopAlarmPreview();
    const pick = answers.alarm;
    if (!pick) return;
    if (!screenTimeHere) {
      if (pick === 'none' || alarmAsked) return then();
      simulate('iOS asks to let Locturne set alarms here. “Don’t Allow” is always an option.', () => {
        setAlarmAsked(true);
        then();
      });
      return;
    }
    setAsking(true);
    try {
      if (pick === 'none') await setAlarmOn(false);
      else {
        await setAlarmSound(pick);
        const result = await setAlarmOn(true);
        track('alarm_access', { result, sound: pick });
      }
    } catch {
      // The Routine's alarm row can switch it on later.
    } finally {
      setAsking(false);
    }
    then();
  };
  // Leaving the alarm page any way (Back too) stops a sound still playing.
  useEffect(() => {
    if (step !== 'alarm') stopAlarmPreview();
  }, [step]);
  /** iOS's prompts, then `then` with their answers. With every night off there are no mornings, so no Motion. */
  const ask = async (then: (got: { notifications: NotificationPermission | null; motion: MotionAccess | null }) => void, withMotion: boolean) => {
    if (asking) return;
    const asksMotion = withMotion && motion === null;
    const asksMethod = withMotion && methodAsks;
    if (!screenTimeHere) {
      const asks = [
        notifications === 'undetermined' && 'notifications',
        asksMotion && 'Motion & Fitness',
        asksMethod && (methodAccessFor(method) === 'location' ? 'location' : 'the camera'),
      ].filter(Boolean);
      if (asks.length === 0) return then({ notifications, motion });
      simulate(`iOS asks about ${asks.join(', then ')} here. “Don’t Allow” is always an option.`, () => {
        if (notifications === 'undetermined') setNotifications('granted');
        if (asksMotion) setMotion('granted');
        if (asksMethod) setMethodAsks(false);
        then({ notifications: notifications === 'undetermined' ? 'granted' : notifications, motion: asksMotion ? 'granted' : motion });
      });
      return;
    }
    setAsking(true);
    const got = { notifications, motion };
    try {
      if (notifications === 'undetermined') {
        const granted = await askForNotifications().catch(() => false);
        got.notifications = granted ? 'granted' : 'denied';
        setNotifications(got.notifications);
      }
      if (asksMotion) {
        const access = await requestMotion();
        got.motion = access;
        setMotion(access);
        track('motion_access', { result: access });
      }
      if (asksMethod) {
        await requestMethodAccess(method);
        setMethodAsks(false);
      }
      then(got);
    } finally {
      setAsking(false);
    }
  };
  // Tonight set: no page after purchase (user 2026-11-05: "We don't need a page"). iOS's
  // prompts come straight up over the paywall, its "We'll remind you" line their reason, then
  // Home. Every night off or a failed arm still stops on `armed`: there's something to do there.
  const autoAsked = useRef(false);
  const askAfterPurchase = useEffectEvent(() => {
    if (autoAsked.current || !permissionsRead) return;
    autoAsked.current = true;
    ask(() => exit(), true);
  });
  useEffect(() => {
    if (leaving) askAfterPurchase();
  }, [leaving, permissionsRead]);
  // The last page: done once iOS has answered, unless an answer left something to read there.
  const askPermissions = () =>
    ask((got) => {
      if (morningWarnings({ ...got, remindTrial: answers.remindTrial, trialEnds, method }).length === 0) exit();
    }, true);
  // The trial reminder needs notifications, and with every night off no later moment asks.
  const openRoutine = () => ask(leaveForRoutine, false);
  /**
   * `armed` with no apps picked yet: into the app, where Home's Bedtime apps card asks for them
   * (user 2026-11-07). No iOS prompt behind "Add them later": a button before one has to say
   * Continue (App Review 5.1.1(iv), 2026-11-16), so notifications are asked later in the app.
   */
  const enterApp = () => exit();

  // While the moon moves (to or from the opener, or into and out of the quiz), the page
  // waits so text enters once it lands.
  const reducedMotion = useReducedMotion();
  const opening = step === 'hello';
  const quiz = moonQuizFor(answers.pain).includes(step);
  // The opener's big moon gave way to the welcome demo (docs/WELCOME_SCREEN.md, 2026-11-02): the
  // moon rests at the bottom there as on every other page, so nothing flies on the way out.
  // The offer: the moon rises to a low horizon under its compare table (user 2026-11-07), and stays there
  // through the paywall after it, so nothing moves between the two (user 2026-11-08).
  const offerMoon = (step === 'offer' || step === 'plans') && offers !== null;
  const moonPlace = quiz ? 'quiz' : offerMoon ? 'offer' : 'rest';
  const [lastMoonPlace, setLastMoonPlace] = useState(moonPlace);
  const riseMs = step === 'reveal' ? REVEAL_SKY_MS : QUIZ_RISE_MS;
  const [moonMoving, setMoonMoving] = useState(0);
  if (lastMoonPlace !== moonPlace) {
    setLastMoonPlace(moonPlace);
    if (!reducedMotion) setMoonMoving(riseMs);
  }
  // The reveal happens in the dark (RevealDark): the moon sinks off the screen under it, so `build`
  // can raise it from below behind Loc, one scene (user 2026-10-26). Back to the quiz, it comes
  // back up the same way. Runs after `build`'s own drop on the way back, so it wins.
  const lastStep = useRef(step);
  useEffect(() => {
    const from = lastStep.current;
    lastStep.current = step;
    const curve = { duration: REVEAL_MOON_MS, easing: Easing.bezier(0.65, 0, 0.35, 1) };
    if (step === 'reveal') moonSink.set(reducedMotion ? MOON_SHOWS_FROM : withTiming(MOON_SHOWS_FROM, curve));
    else if (from === 'reveal' && step !== 'build') {
      moonSink.set(Math.min(moonSink.get(), MOON_SHOWS_FROM));
      moonSink.set(reducedMotion ? 0 : withTiming(0, curve));
    }
  }, [step, reducedMotion]);
  useEffect(() => {
    if (!moonMoving) return;
    const timer = setTimeout(() => setMoonMoving(0), moonMoving);
    return () => clearTimeout(timer);
  }, [moonMoving, step]);

  // Loc is a web view (LocStage), and an app's first web view starts WebKit's processes, a long
  // stall on the main thread. Left to `build` or the paywall, that landed mid-transition. A
  // hidden one started once a page has settled takes that cost while nothing moves.
  const [warmLoc, setWarmLoc] = useState(false);
  useEffect(() => {
    if (warmLoc || Platform.OS !== 'ios' || step === 'hello') return;
    const timer = setTimeout(() => setWarmLoc(true), WARM_LOC_AFTER_MS);
    return () => clearTimeout(timer);
  }, [warmLoc, step]);

  // B6: the reveal's and the demo's buttons wait until their payoff has played, so it can't be
  // tapped past. Keyed by visit, so coming back replays it. The timer is a backstop: a payoff
  // that never reports (no layout, a dropped callback) mustn't leave the button dead.
  const visit = `${step}-${nav.visit}`;
  const [payoffAt, setPayoffAt] = useState<string | null>(null);
  // Back lands on the same key it left, so forget the payoff on every move, not just new keys.
  const [shownVisit, setShownVisit] = useState(visit);
  if (shownVisit !== visit) {
    setShownVisit(visit);
    setPayoffAt(null);
  }
  const onPayoff = useCallback(() => setPayoffAt(visit), [visit]);
  useEffect(() => {
    if (!PAYOFF_STEPS.includes(step)) return;
    const timer = setTimeout(onPayoff, PAYOFF_BACKSTOP_MS);
    return () => clearTimeout(timer);
  }, [step, onPayoff]);

  const compact = useCompact();
  const scheduleNow = new Date();
  const savedRoutine = getPendingRoutine()?.routine ?? getRoutine();
  let scheduledNight = firstEnabledNight(answers.bedtime, answers.wake, savedRoutine.activeNights, scheduleNow);
  // After saving, use the same pending-edit and enabled-night rules as Home.
  if (finished) {
    const start = nextNightOn(scheduleNow);
    if (!start) scheduledNight = null;
    else {
      const around = nightsAround(start, toLockSettings(nightAt(start).routine));
      const night = start < around.latest.end ? around.latest : around.next;
      scheduledNight = { start, end: night.end };
    }
  }
  const screen = renderStep({
    scheduledNight,
    step,
    answers,
    numbers,
    set,
    choose,
    next,
    go,
    edit,
    exit,
    simulate,
    lateNight,
    newYear,
    compact,
    exitArm,
    editing: returnTo !== null,
    offers,
    offersFailed,
    retryOffers,
    buy,
    busy,
    restorePurchases,
    entitled,
    finishSetup: () => finishSetup(),
    setUpMethod,
    scanSource,
    setScanSource,
    scanQr,
    scanPrinted,
    printScanCode,
    openScanner: () => {
      setScanMark(getScanCode()?.registeredAt);
      setSettingUp('scan');
    },
    screenTime,
    accessPending: screenTimeHere && screenTime !== 'refused' && getAccess() !== 'approved',
    asksApple: screenTimeHere && getAccess() !== 'approved',
    askScreenTime,
    askMotion,
    askAlarm,
    retryScreenTime,
    setUpLater,
    live: screenTimeHere ? { selectionId: 'night', count: picks, revision: pickRevision } : null,
    openPicker,
    putToSleep,
    onIconRef,
    arm,
    retryArm,
    openRoutine,
    enterApp,
    motion,
    // Motion & Fitness still to be asked: the method page's button brings up iOS's prompt.
    motionAsks: screenTimeHere && motion === null,
    methodAsks,
    setupAsks,
    notifications,
    trialEnds,
    askPermissions,
    asking,
    payoff: payoffAt === visit,
    onPayoff,
    reduced: reducedMotion,
  });

  // Pages leave instead of cutting (docs/DUOLINGO_MOTION.md): the page and its button on the way out stay a moment.
  // A money page waiting on the App Store's prices is its own page: when they come, it fades out and the
  // paywall comes in with its entrance, instead of snapping from the waiting line to the plans (user 2026-11-08).
  const waitingForPrices = (step === 'plans' || step === 'declined') && !offers;
  const pageKey = `${step}-${history.length}${waitingForPrices ? '-prices' : ''}`;
  // `build` runs its own way out: Loc leaves, then the ground and its button slide down (user 2026-10-26).
  const isBuild = (key: string) => key.startsWith('build-');
  // The reveal's dots drop off the screen before `build` comes up (a light user's text-only reveal just fades).
  const isReveal = (key: string) => key.startsWith('reveal-');
  // The opener runs its own way out too: its phone, words and buttons fade, and the sky comes up (welcome-hero.tsx).
  const holds = (key: string) =>
    isBuild(key)
      ? BUILD_EXIT_MS
      : isReveal(key) && (numbers.skipped || !numbers.lightUser)
        ? REVEAL_EXIT_MS
        : key.startsWith('hello-')
          ? OPENER_HOLD_MS
          : 0;
  // The page and its button swap as one, so the page that leaves is cleared in one render, not
  // one for the page and another for its button just as the next page's words come in.
  const pages = useSwap(
    pageKey,
    history.length,
    moonMoving
      ? null
      : {
          body: (
            <View style={[styles.fill, quiz && { paddingTop: quizContentTop(height, insets.top) }]}>
              <MoonSurface value={quiz}>{screen.body}</MoonSurface>
            </View>
          ),
          footer: screen.footer ? { footer: screen.footer, secondary: screen.secondary, wash: quiz } : null,
        },
    holds,
  );
  const footers = pages.flatMap((page) => (page.value.footer ? [{ ...page, value: page.value.footer }] : []));
  const buildPage = pages.find((page) => isBuild(page.key));
  // The page after the opener is built at once, under it, and comes in as the opener's fade ends.
  const afterOpener = pages.some((page) => page.leaving && page.key.startsWith('hello-'));
  const dark = step === 'reveal' || pages.some((page) => isReveal(page.key));

  // The code setup is part of `tomorrow`'s place in the chapter.
  const progress = progressFor(step === 'scan-code' ? 'tomorrow' : step, answers.pain);
  // The setup page's bar is the flow's own: same back, same chapter, same Exit.
  const setUpHeader = (back: () => void) => (
    <TopBar
      progress={progress}
      onBack={back}
      onExit={
        canLeave
          ? () => {
              setSettingUp(null);
              leave();
            }
          : undefined
      }
    />
  );

  return (
    <View ref={rootRef} style={styles.root}>
      {warmLoc ? (
        <View style={styles.warmLoc} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <LocStage mood="awake" share={0.5} present={false} dom={WARM_LOC_DOM} />
        </View>
      ) : null}
      {/* Always the original moon, whatever was worn before (a reinstall can bring back another, user 2026-11-19). */}
      <NightSky quiz={quiz || offerMoon} arcAt={offerMoon ? OFFER_ARC_AT : undefined} drift={opening} riseMs={riseMs} original />
      <WelcomeHero shown={opening} />
      <RevealDark shown={dark} />
      {buildPage ? <BuildFloor key={buildPage.key} leaving={buildPage.leaving !== null} after={buildPage.held} /> : null}
      <Animated.View style={[styles.fill, pageStyle]} pointerEvents={sleepFrom ? 'none' : 'auto'}>
        <Shell
          progress={step === 'declined' ? null : progress}
          centered
          // Unclipped while a page runs its own way out: Loc and the reveal's squares leave past the body's edge.
          // And on the paywall, whose heading sits up in the top bar's empty middle (user 2026-10-27).
          clip={step !== 'plans' && !buildPage?.leaving && !pages.some((page) => page.leaving && isReveal(page.key))}
          onBack={back}
          // The one-time offer is Sunlitt's (user 2026-11-25): only an X, top left, back to the plans.
          backIcon={step === 'declined' ? 'close' : 'back'}
          // Restore is never up here: it's always under Get started, the corner empty on a first run (user 2026-11-12).
          onExit={step === 'declined' ? undefined : canLeave ? leave : closeX}
          exitLabel="Exit"
          exitIcon={onMoneyStep}
          footer={
            footers.length > 0 ? (
              <View>
                {footers.map((page) => (
                  <FooterEnter
                    key={page.key}
                    leaving={page.leaving}
                    // The opener's footer keeps its room as it leaves, and the next one lies over it: the opener's
                    // words sit on its footer, and dropped 40pt onto the buttons when a shorter footer took over.
                    alone={footers.length === 1 || page.key.startsWith('hello-')}
                    under={afterOpener && !page.leaving}
                    selfTimed={page.key.startsWith('hello-')}
                    secondary={page.value.secondary}
                    wash={page.value.wash}
                    sheet={isBuild(page.key)}
                    // A sheet arriving after the reveal waits for the moon to rise first, as `build`'s ground does.
                    held={page.held + (isBuild(page.key) && !page.leaving && moonBelow() ? BUILD_RISE_FIRST_MS : 0)}
                  >
                    {page.value.footer}
                  </FooterEnter>
                ))}
              </View>
            ) : undefined
          }
        >
          <View style={styles.fill}>
            {pages.map((page) => (
              <StepEnter
                key={page.key}
                motion={MOTION[step] ?? 'focus'}
                leaving={page.leaving}
                replaced={page.replaced}
                held={page.held}
                early={afterOpener && !page.leaving ? OPENER_ENTER_AT_MS : 0}
              >
                {page.value.body}
              </StepEnter>
            ))}
          </View>
        </Shell>
      </Animated.View>
      {settingUp ? (
        <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={StyleSheet.absoluteFill}>
          {settingUp === 'place' ? (
            <PlacePick select={false} header={setUpHeader} onClose={setUpClosed} />
          ) : (
            <ScanScreen
              mode="setup"
              start={{ source: scanSource, expect: scanSource === 'qr' ? scanQr : undefined }}
              header={setUpHeader}
              onClose={setUpClosed}
            />
          )}
        </Animated.View>
      ) : null}
      {sleepFrom ? <SleepDrop apps={answers.apps} from={sleepFrom} onDone={wokeUp} /> : null}
      {pickerList ? (
        <ScreenTimePicker
          list={pickerList}
          header={PICKER_HEADER}
          footer="Phone calls always get through. Leave out anything you need at night."
          onPicked={() => {
            // A draft only joins the night list on close (`finishListEdit`).
            if (pickerList !== 'night') return;
            setPicks(selectionSize('night'));
            setPickRevision((r) => r + 1);
          }}
          onClose={() => pickerClosed(pickerList)}
        />
      ) : null}
      <AppPickerSheet
        open={previewPickerOpen}
        apps={answers.apps}
        onClose={() => setPreviewPickerOpen(false)}
        onDone={(picked) => {
          set('apps', picked);
          setPreviewPickerOpen(false);
          track('apps_picked', { count: picked.length });
        }}
      />
      <SimulatedPrompt
        prompt={simulated}
        onContinue={() => {
          const then = simulated?.then;
          setSimulated(null);
          then?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Clipped: the sky's moon layers run past the screen edges, which on web widened the
  // page so full-screen sheets and prompts spilled off the right side.
  root: { flex: 1, backgroundColor: Nocturne.bg, overflow: 'hidden' },
  fill: { flex: 1 },
  warmLoc: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0 },
});
