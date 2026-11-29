import { router, useGlobalSearchParams, usePathname, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { resumeRehearsal } from '@/features/dev/rehearsal/rehearsal';
import { resumeTestLock } from '@/features/dev/wake-lab/wake-preview';
import { setPaywallOpen, wasClosedAtPaywall } from '@/features/onboarding/setup';
import { openDuePayoff } from '@/features/wake/open-payoff';
import { track } from '@/lib/analytics';
import { startAlarms, takeImUpRoute } from '@/lib/alarm/controller';
import { armTonight } from '@/lib/arm';
import { feedSiteFromTap, isFeedTap } from '@/lib/feeds/entry';
import { revealApp } from '@/lib/launch-splash';
import { paidSettleCount, settleSubscription } from '@/lib/lock-controller';
import { onProofChange } from '@/lib/morning-proof';
import {
  askForNotifications,
  dismissMorningNotes,
  onNotificationTap,
  opensWakeScreen,
  rescheduleNotifications,
  shouldAskForNotifications,
  syncTrialEnd,
  setupScanShowing,
  wakeScreenShowing,
} from '@/lib/notifications';
import { takePendingApproval } from '@/lib/pending-purchase';
import { currentTrialEnd, isEntitled, isPurchasing, onEntitled } from '@/lib/purchases';
import { devAwake } from '@/lib/dev-awake';
import { DEFAULT_ROUTINE, hasRoutine, saveRoutine } from '@/lib/routine';
import { getAccess, getArmedNight, isScreenTimeAvailable, shownSelection } from '@/lib/screen-time';
import { getSites } from '@/lib/websites';

/**
 * Asks whether there's a subscription and acts on it (`settleSubscription`): without one,
 * everything stands down from the next bedtime; with one, anything stood down comes back,
 * and tonight is armed if nothing is: the purchase was waiting (Ask to Buy, a bank check)
 * and has gone through since, a restore found one, or the night was lost. Nothing arms
 * before purchase. `isEntitled` falls back to the cached answer offline, so a paid user
 * keeps (and gets back) their lock without a network.
 */
export function armIfPaid(): void {
  if (!isScreenTimeAvailable()) return;
  // Settled even before a routine exists: the always list, limits and Block now are gated on
  // the stand-down too, and someone who left onboarding early has Screen Time access.
  // An unpaid answer is dropped if a purchase or restore settled as paid while it was asked
  // (Apple's sheets bring the app back to the front mid-purchase), or one is still running.
  const asked = paidSettleCount();
  const stale = () => paidSettleCount() !== asked || isPurchasing();
  isEntitled().then(
    (paid) => {
      if (!paid && stale()) return;
      // An Ask to Buy approval that landed after the paywall closed (onboarding reports the
      // one it sees itself): the funnels start from `purchase_result = purchased`.
      if (paid && !isPurchasing() && takePendingApproval()) {
        track('purchase_result', { target: 'approved', page: 'later', status: 'purchased' });
      }
      settleSubscription(paid);
      // A stand-down took the armed night away, and Health still reads "on": replan, or
      // "Bedtime in 15 minutes" keeps coming with nothing to block.
      rescheduleNotifications().catch(() => {});
      followTrial();
      if (!paid || getArmedNight() || getAccess() !== 'approved' || (shownSelection('night').size === 0 && getSites('night').length === 0)) return;
      // Paid with nothing saved (onboarding left before its setup step): the default routine
      // stands in, so there's always a bedtime rather than "No bedtime scheduled".
      if (!hasRoutine()) saveRoutine(DEFAULT_ROUTINE);
      // The bedtime and morning notes only plan for an armed night.
      armTonight()
        .then(() => rescheduleNotifications())
        .catch(() => {});
    },
    // Only the store's answer lands here (not a failed arm or reschedule): it didn't answer and
    // nothing is cached, so never bought here (a reinstall has no lock to lose either). Nothing
    // paid runs until it does; the next open asks again.
    () => {
      if (!getArmedNight() && !stale()) settleSubscription(false);
    },
  );
}

/**
 * The trial reminder and Home's "Then the annual plan starts" follow the store: gone once
 * the trial is cancelled in Apple's sheet or refunded, back if auto-renew is turned on again.
 * Runs only after the store or the cache answered, so an offline open doesn't lose it.
 */
let trialRequest = 0;
function followTrial(): void {
  const request = ++trialRequest;
  currentTrialEnd()
    .then((end) => request === trialRequest ? syncTrialEnd(end) : undefined)
    .catch(() => {});
}

/**
 * Once per launch, from the tabs (the root navigator is mounted by then):
 * - No saved routine yet: this is a first launch, so open onboarding.
 * - Otherwise `armIfPaid`, and again each time the app comes back to the front, so a
 *   subscription that ended is noticed (and one renewed or restored elsewhere too).
 *
 * - The first night has held or a morning was proven, and iOS hasn't asked yet: show iOS's
 *   notification prompt (GAME_PLAN: "Asked for after the first successful night").
 *
 * And for as long as the app runs:
 * - A subscription that turns on outside a purchase (a parent approves Ask to Buy while the
 *   app is open) arms tonight the same way.
 * - A tap on the shield-tap or morning notification opens the wake-up screen (a shield
 *   button can't open the app; its notification can).
 */
export function useAppStart(): void {
  // At launch: where a cold deep link put the app. After that: what's in front, for a tap.
  const pathname = usePathname();
  // The dev labs (`app/(dev)`: Wake preview, Loc studio, the onboarding preview…) open by URL
  // in a browser, where storage is in memory and there's never a routine.
  // `/scan` sets up the code or scans it: only the scan is a wake-up screen. `?demo=1` is a
  // screen with made-up facts (the morning payoff), opened by URL like a lab.
  const { mode, demo } = useGlobalSearchParams<{ mode?: string; demo?: string }>();
  // Only where the labs run (as `app/(dev)` gates itself): a release link can't skip onboarding.
  const segments = useSegments() as string[];
  const devLab = (__DEV__ || process.env.EXPO_PUBLIC_DEV_LABS === '1') && (segments[0] === '(dev)' || !!demo);
  const shown = useRef({ pathname, mode });
  useEffect(() => {
    shown.current = { pathname, mode };
  }, [pathname, mode]);
  useEffect(() => {
    // Dev, in a browser: `?awake=1` skips onboarding with the default routine, on a clock moved to
    // the afternoon (dev-awake.web.ts). The browser keeps nothing between loads.
    if (!hasRoutine() && devAwake) saveRoutine(DEFAULT_ROUTINE);
    if (!hasRoutine()) {
      // Not when a link already opened it (`/onboarding?…` on a fresh install): a second copy
      // would be pushed on top, and finishing one would land on the other.
      // Nor over a dev lab: it's what they came to look at. (In a release build the lab route
      // sends itself to onboarding: `leaveLab`.)
      // Still under the launch screen, so straight in, no slide: onboarding lifts it once drawn.
      if (pathname !== '/onboarding' && !devLab && segments[0] !== '(dev)') router.push({ pathname: '/onboarding', params: { launch: '1' } });
      else if (pathname !== '/onboarding') revealApp();
      armIfPaid();
      return;
    }
    // Opening on the tabs: they're drawn. After a wake-up done away from Home (the shield's
    // "I'm up"), the payoff opens under the launch screen instead, with no fade, and lifts it
    // once drawn (morning-won.tsx): the app starts on it, never Home then a cut (user 2026-11-05).
    if (devLab || segments[0] === '(dev)' || !openDuePayoff()) revealApp();
    // Closed at the paywall last time: back to it with their setup, unless they've paid since
    // (a purchase that finished as the app died). Offline, the paywall says the store isn't answering.
    if (wasClosedAtPaywall() && pathname !== '/onboarding' && !devLab && segments[0] !== '(dev)') {
      const resume = () => router.push({ pathname: '/onboarding', params: { resume: 'paywall' } });
      isEntitled().then((paid) => (paid ? setPaywallOpen(false) : resume()), resume);
    }
    shouldAskForNotifications()
      .then((ask) => (ask ? askForNotifications() : false))
      .catch(() => {});
    armIfPaid();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per launch, where it started
  }, []);

  useEffect(() => onEntitled(armIfPaid), []);

  // You → Rehearse a night and Test the lock (dev and preview builds): a rehearsal's morning or
  // result, and a test lock's morning on Home, on every open; each given up once forgotten.
  useEffect(() => {
    if (!__DEV__ && process.env.EXPO_PUBLIC_DEV_LABS !== '1') return;
    const resume = () => {
      resumeRehearsal();
      resumeTestLock();
    };
    resume();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && resume());
    const tick = setInterval(resume, 15_000);
    return () => {
      sub.remove();
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      // Back to the front after the shield's "I'm up": straight onto the payoff, no fade over Home.
      openDuePayoff();
      armIfPaid();
    });
    return () => sub.remove();
  }, []);

  // A morning just unlocked (wake-up, pass, emergency unlock): its "apps stay asleep"
  // notification must not fire.
  // (By the proof itself: the list is capped, so its length stops changing after a month.)
  useEffect(
    () =>
      onProofChange(() => {
        rescheduleNotifications().catch(() => {});
        dismissMorningNotes().catch(() => {});
      }),
    [],
  );

  // The morning alarm (lib/alarm; off until `ALARMS_READY`): rings kept in step with the lock, and the
  // ring's "I'm up" opens the wake screen, as a morning notification's tap does.
  useEffect(() => startAlarms(), []);
  useEffect(() => {
    const openIfImUp = () => {
      if (!takeImUpRoute() || !hasRoutine()) return;
      const { pathname: path, mode: shownMode } = shown.current;
      if (setupScanShowing(path, shownMode)) router.replace('/wake');
      else if (!wakeScreenShowing(path, shownMode)) router.navigate('/wake');
    };
    openIfImUp();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && openIfImUp());
    return () => sub.remove();
  }, []);

  useEffect(
    () =>
      onNotificationTap((identifier) => {
        // The block screen's "Open without Reels": the site in Feeds (lib/feeds/entry.ts).
        if (isFeedTap(identifier)) {
          const site = feedSiteFromTap(identifier);
          router.navigate(site ? `/feeds?site=${site}` : '/feeds');
          return;
        }
        // Not while a wake or scan screen is already open: `/wake` becomes `/scan` for a scan
        // routine, so navigating would stack another copy (and drop a walk's `?method=steps`).
        // A code setup screen left open is replaced: from bed it can't do anything.
        if (!opensWakeScreen(identifier) || !hasRoutine()) return;
        const { pathname: path, mode: shownMode } = shown.current;
        if (setupScanShowing(path, shownMode)) router.replace('/wake');
        else if (!wakeScreenShowing(path, shownMode)) router.navigate('/wake');
      }),
    [],
  );
}
