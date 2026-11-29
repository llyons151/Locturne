import type { FeedSite } from '@/lib/feeds/sites';

/** What was stopped: a short-video page, or a hand-off to the site's own (blocked) app. */
export type BlockKind = 'short' | 'app';

export type FeedViewProps = {
  site: FeedSite;
  /** The site on screen. One switched away from stays loaded, with its videos paused. */
  active: boolean;
  onBlocked: (kind: BlockKind) => void;
};
