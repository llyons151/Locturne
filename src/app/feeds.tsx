import { useLocalSearchParams } from 'expo-router';

import { LeaveRoute } from '@/components/leave-route';
import { FeedsScreen } from '@/features/feeds/feeds-screen';
import { feedSiteParam, FEEDS_OPEN } from '@/lib/feeds/entry';

/**
 * Feeds only (docs/FEEDS_ONLY.md). Until `FEEDS_READY`, a release build leaves at once (a
 * locturne://feeds link must not reach it); dev and preview builds open it from Developer.
 * `?site=instagram` opens that site: a Home Screen shortcut, an automation, the block screen's tap.
 */
export default function FeedsRoute() {
  const { site } = useLocalSearchParams<{ site?: string }>();
  if (!FEEDS_OPEN) return <LeaveRoute />;
  return <FeedsScreen site={feedSiteParam(site)} />;
}
