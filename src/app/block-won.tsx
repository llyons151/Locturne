'use no memo';
// Reads the App Group's finished block during render, which changes outside React.

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { LeaveRoute } from '@/components/leave-route';
import { pickAppState } from '@/features/dev/state-lab/app-states';
import { demoBlock, dueBlockWin, markBlockWinShown, startDemoBlock } from '@/features/nap/block-won';
import { BlockWonScreen } from '@/features/nap/block-won-screen';
import { revealApp } from '@/lib/launch-splash';

/** The demo's block: its length, and how long Home shows it asleep before it ends. */
const DEMO_MINUTES = 130;
const DEMO_ENDS_IN_MS = 7000;

/**
 * The Block now victory (features/nap/block-won-screen.tsx). Home opens it once, when a block
 * that ran its whole length has ended (`openBlockWon`). `?demo=1` (dev labs): opened straight
 * from a link, it puts Home in a made-up block that ends a few seconds later, so the whole thing
 * plays as in the app: the sleeping Home, the victory over it, Done back to the awake Home.
 */
export default function BlockWonRoute() {
  const params = useLocalSearchParams<Record<string, string>>();
  const labs = __DEV__ || process.env.EXPO_PUBLIC_DEV_LABS === '1';
  const demo = !!params.demo && labs;
  const cold = demo && !params.over;
  useEffect(() => {
    if (!cold) return;
    startDemoBlock(Number(params.minutes) || DEMO_MINUTES, Number(params.endsIn) || DEMO_ENDS_IN_MS);
    pickAppState('nap-ending');
    // `demo` rides along so a fresh browser isn't sent to onboarding (use-app-start.ts).
    router.replace({ pathname: '/', params: { demo: '1' } });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Read once: marking it shown below removes it.
  const [win] = useState(() => (cold ? null : demo ? demoBlock() : dueBlockWin()));
  useEffect(() => {
    if (win && !demo) markBlockWinShown();
  }, [win, demo]);
  useEffect(() => {
    if (!cold) revealApp();
  }, [cold]);
  if (cold) return null;
  if (!win) return <LeaveRoute />;
  const done = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return <BlockWonScreen win={win} onDone={done} />;
}
