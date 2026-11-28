import { Host } from '@expo/ui/swift-ui';

import type { WeekDay } from './week';
import type { WeekReveal } from './week-reveal';
import { WeekDots } from './week-dots-native';

/** The week's day dots outside a SwiftUI page (the morning payoff): Home's, mist and all. */
export function WeekStrip({ days, reduced, reveal }: { days: WeekDay[]; reduced: boolean; reveal?: WeekReveal }) {
  return (
    <Host matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }} colorScheme="dark">
      <WeekDots days={days} reduced={reduced} reveal={reduced ? undefined : reveal} />
    </Host>
  );
}
