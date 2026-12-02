import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { OnboardingFlow, type PreviewEdge } from '@/features/onboarding/onboarding-flow';
import { revealApp } from '@/lib/launch-splash';
import { hasRoutine } from '@/lib/routine';

export default function OnboardingScreen() {
  // `?step=<id>` jumps straight to a screen while reviewing the draft; `?exit=<arm>` picks
  // the exit-offer test arm (none, half-price, longer-trial); `?newyear=1` shows the New Year
  // week copy on any date; `?pain=night` makes a `?step=` jump land inside that branch
  // (docs/ONBOARDING_BRANCHES.md).
  // Review tools only: in the App Store build a `locturne://onboarding?step=declined&exit=…`
  // link would open the one-time exit offer for anyone, as often as they liked.
  // `?paywall=1` (You → Redo onboarding): the paywall shows even on a subscribed phone.
  // `?answers=<json>`, `?offers=fail`, `?screentime=refused`: the onboarding preview's edge cases.
  // `?store=1`: the paywall as the App Store build has it (no Exit or skip; the X after 4 s), to try the exit offer.
  // `?prep=N` / `?pw=N`: the pre-paywall and trial-first paywall versions (tools/paywall-versions-lab, 2026-12-01).
  const { step, exit, resume, newyear, insets, pain, paywall, answers, offers, screentime, store, prep, pw } = useLocalSearchParams<{
    prep?: string;
    pw?: string;
    store?: string;
    step?: string;
    pain?: string;
    exit?: string;
    resume?: string;
    newyear?: string;
    insets?: string;
    paywall?: string;
    answers?: string;
    offers?: string;
    screentime?: string;
  }>();
  // A first launch opens here under the launch screen (`useAppStart`): lift it once this page has
  // drawn, a beat after mounting, as the modal is put up without its slide.
  useEffect(() => {
    const t = setTimeout(revealApp, 80);
    return () => clearTimeout(t);
  }, []);
  const review = __DEV__ || Platform.OS === 'web';
  const devLabs = review || process.env.EXPO_PUBLIC_DEV_LABS === '1';
  // `?resume=paywall` (the You tab and Home's Subscribe): straight to the plans with the
  // saved setup, for someone who left at the paywall or whose subscription ended.
  // Only with a saved setup: someone who left before `commit` gets the questions, not the
  // defaults (and leaving the offer would save those, ending onboarding for good).
  if (resume === 'paywall' && hasRoutine()) return <OnboardingFlow resumeAtPaywall />;
  const flow = (
    <OnboardingFlow
      // Preview builds too, for You → Developer → Screenshot pages; never the App Store build.
      initialStep={devLabs ? step : undefined}
      exitOffer={review ? exit : undefined}
      newYear={review && newyear === '1'}
      pain={devLabs ? pain : undefined}
      showPaywall={devLabs && paywall === '1'}
      asStore={review && store === '1'}
      preview={review ? previewEdge(answers, offers, screentime, prep, pw) : undefined}
    />
  );
  // `?insets=59,34` (top,bottom): an iPhone's safe areas inside the onboarding preview's
  // phone frames, where the browser reports none (features/dev/onboarding-preview).
  const [top, bottom] = review && insets ? insets.split(',').map(Number) : [];
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return flow;
  return <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>{flow}</SafeAreaInsetsContext.Provider>;
}

function previewEdge(answers?: string, offers?: string, screentime?: string, prep?: string, pw?: string): PreviewEdge | undefined {
  if (!answers && !offers && !screentime && !prep && !pw) return undefined;
  let parsed: PreviewEdge['answers'];
  try {
    parsed = answers ? (JSON.parse(answers) as PreviewEdge['answers']) : undefined;
  } catch {
    parsed = undefined;
  }
  return {
    answers: parsed,
    offersFail: offers === 'fail',
    screenTimeRefused: screentime === 'refused',
    prep: Number(prep) || undefined,
    paywall: Number(pw) || undefined,
  };
}
