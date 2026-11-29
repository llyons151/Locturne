import { useLocalSearchParams } from 'expo-router';

import { LeaveRoute } from '@/components/leave-route';
import { FeedsSetup } from '@/features/feeds/feeds-setup';
import { feedSiteParam, FEEDS_OPEN } from '@/lib/feeds/entry';

/** Feeds setup for one site, a sheet over Feeds (`?site=instagram`). Same gate as Feeds. */
export default function FeedsSetupRoute() {
  const { site } = useLocalSearchParams<{ site?: string }>();
  if (!FEEDS_OPEN) return <LeaveRoute />;
  return <FeedsSetup site={feedSiteParam(site) ?? 'instagram'} />;
}
