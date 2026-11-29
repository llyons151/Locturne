/**
 * The ways into Feeds only from outside its screen (docs/FEEDS_ONLY.md, "Ways in", user 2026-11-29):
 *
 * - **A link per site** (`feedLink`): locturne://feeds?site=instagram. iOS doesn't let an app put
 *   icons on the Home Screen, so the person makes one in Shortcuts ("Open URLs" with this link), and
 *   the same link is what a Shortcuts automation opens when the real app is opened ("When Instagram
 *   is opened → Run immediately"). The setup sheet (features/feeds/feeds-setup.tsx) walks them through both.
 * - **The block screen** (`FEED_APPS`): on a daytime shield (the always list, a used-up limit) over
 *   one of these apps, a second button. A shield button can't open an app, so it sends a notification
 *   (`feedTap`), and tapping that opens the site here. The extensions match the shielded app by its
 *   bundle id (targets/*\/LocturneFeeds.swift).
 */
import { FEEDS_READY } from './flag.ts';
import { FEED_SITE_IDS, FEED_SITES, type FeedSiteId } from './sites.ts';

declare const __DEV__: boolean | undefined;

/** Feeds can be opened in this build: once live, or in dev and preview builds to try it. */
export const FEEDS_OPEN: boolean =
  FEEDS_READY || (typeof __DEV__ !== 'undefined' && !!__DEV__) || process.env.EXPO_PUBLIC_DEV_LABS === '1';

export function isFeedSiteId(value: unknown): value is FeedSiteId {
  return typeof value === 'string' && (FEED_SITE_IDS as readonly string[]).includes(value);
}

/** The link that opens one site in Feeds, for a Home Screen shortcut or an automation. */
export function feedLink(id: FeedSiteId): string {
  return `locturne://feeds?site=${id}`;
}

/** The real app behind each site, and what the block screen and the setup call it. DRAFT words. */
export const FEED_APPS: Record<FeedSiteId, { bundleId: string; without: string; button: string }> = {
  instagram: { bundleId: 'com.burbn.instagram', without: 'Instagram without Reels', button: 'Open without Reels' },
  youtube: { bundleId: 'com.google.ios.youtube', without: 'YouTube without Shorts', button: 'Open without Shorts' },
};

const TAP_PREFIX = 'locturne.feedTap.';

/** The notification the block screen's second button sends; tapping it opens the site in Feeds. */
export function feedTap(id: FeedSiteId) {
  return {
    title: FEED_APPS[id].without,
    body: 'Tap to open it in Locturne. Your DMs are there, the scrolling isn’t.',
    identifier: `${TAP_PREFIX}${id}`,
    userInfo: { url: feedLink(id) },
  };
}

/** Is this tapped notification one of the block screen's feed taps? */
export function isFeedTap(identifier: string): boolean {
  return identifier.startsWith(TAP_PREFIX);
}

/** The site a feed tap opens; null for the `any` one (Feeds opens on its first site). */
export function feedSiteFromTap(identifier: string): FeedSiteId | null {
  if (!isFeedTap(identifier)) return null;
  const id = identifier.slice(TAP_PREFIX.length);
  return isFeedSiteId(id) ? id : null;
}

/**
 * What the shield extension needs to add the second button: the label for each real app, keyed by
 * bundle id (it only knows the shielded app by that), and the site to remember the app's token as.
 */
export function shieldFeedButtons(): Record<string, { site: FeedSiteId; label: string }> {
  return Object.fromEntries(FEED_SITE_IDS.map((id) => [FEED_APPS[id].bundleId, { site: id, label: FEED_APPS[id].button }]));
}

/**
 * The notification for each site, plus `any` for an app the action extension can't place (iOS may
 * not let the shield's look extension write down which app it was): that one opens Feeds as it is.
 */
export function shieldFeedTaps() {
  const any = {
    title: 'Open it without the scrolling',
    body: 'Tap to open your feeds in Locturne.',
    identifier: `${TAP_PREFIX}any`,
    userInfo: { url: 'locturne://feeds' },
  };
  return { ...Object.fromEntries(FEED_SITE_IDS.map((id) => [id, feedTap(id)])), any };
}

/** The setup sheet's site, read from a route param. */
export function feedSiteParam(value: unknown): FeedSiteId | null {
  const one = Array.isArray(value) ? value[0] : value;
  return isFeedSiteId(one) ? one : null;
}

export { FEED_SITES };
