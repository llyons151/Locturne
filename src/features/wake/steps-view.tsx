import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BigNumber, Track } from '@/components/meter';
import { useSmoothSteps } from '@/hooks/use-smooth-steps';
import { useStepPips } from '@/hooks/use-step-pips';
import { useStepCount } from '@/hooks/use-step-count';
import { formatPreset } from '@/lib/text';
import { stepsLine } from '@/lib/wake/lines';
import { Space } from '@/theme';

import { Body, MotionOff, Voice } from './parts';

/**
 * "Walk it off": steps since morning start, counted live while he complains. Steps walked
 * before opening the app already count, so someone who got up and made coffee may find
 * they're done the moment it opens.
 *
 * When steps can't be counted at all (Motion & Fitness off, or no step counter, as on an
 * iPad), `stuck` is shown too, so there's always a way forward (GAME_PLAN: "Never leave
 * someone stuck").
 */
export function StepsView({
  goal,
  morningStart,
  onMet,
  footer,
  stuck,
}: {
  goal: number;
  morningStart: Date;
  onMet: () => void;
  footer?: ReactNode;
  stuck?: ReactNode;
}) {
  const { status, steps } = useStepCount(true, morningStart, goal);
  useStepPips(status === 'counting', steps, goal);
  const walked = status === 'counting' && steps >= goal;
  // Shown a step at a time between the pedometer's batches; met on the raw count.
  const smooth = useSmoothSteps(status === 'counting' ? Math.min(steps, goal) : null);

  useEffect(() => {
    if (walked) onMet();
  }, [walked, onMet]);

  if (status === 'denied') {
    return (
      <View style={styles.page}>
        <Voice text="I can't hear you walking." />
        <View style={styles.flex} />
        <View style={styles.bottom}>
          <MotionOff what="count your steps" />
          {footer}
          {stuck}
        </View>
      </View>
    );
  }

  if (status === 'unavailable') {
    return (
      <View style={styles.page}>
        <View style={styles.top}>
          <Voice text="I can't count steps on this." />
          <Body>Steps need the iPhone&apos;s motion sensor, and this device doesn&apos;t have one I can read.</Body>
        </View>
        <View style={styles.flex} />
        <View style={styles.bottom}>
          {footer}
          {stuck}
        </View>
      </View>
    );
  }

  const shown = smooth ?? Math.min(steps, goal);
  // From the number on screen, so "N more" adds up with it.
  const left = Math.max(0, goal - shown);
  const since = formatPreset(morningStart.getHours() * 60 + morningStart.getMinutes());

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Voice text={stepsLine(steps, goal)} />
        <Body>Steps since {since} count, even the ones you took before opening me.</Body>
      </View>

      <View style={styles.flex} />

      <View
        style={styles.meter}
        accessible
        accessibilityLabel={`${shown} of ${goal} steps. ${left} more wakes your apps.`}
      >
        <BigNumber value={status === 'starting' ? '–' : String(shown)} caption={`of ${goal} steps`} />
        <Track progress={goal > 0 ? shown / goal : 1} />
        <Body>{left > 0 ? `${left} more and your apps wake up.` : 'That will do.'}</Body>
      </View>

      <View style={styles.bottom}>{footer}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, gap: Space.l },
  flex: { flex: 1, minHeight: Space.xxl },
  top: { gap: Space.l, marginTop: Space.xxl },
  meter: { gap: Space.m },
  bottom: { gap: Space.l, paddingTop: Space.l, paddingBottom: Space.s },
});
