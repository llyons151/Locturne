import { LeaveRoute } from '@/components/leave-route';
import { FeedsScreen } from '@/features/feeds/feeds-screen';
import { FEEDS_READY } from '@/lib/feeds/flag';

/**
 * Feeds only (docs/FEEDS_ONLY.md). Until `FEEDS_READY`, a release build leaves at once (a
 * locturne://feeds link must not reach it); dev and preview builds open it from Developer.
 */
export default function FeedsRoute() {
  if (!FEEDS_READY && !__DEV__ && process.env.EXPO_PUBLIC_DEV_LABS !== '1') return <LeaveRoute />;
  return <FeedsScreen />;
}
