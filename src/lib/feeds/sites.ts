/**
 * Feeds only: the social sites' own mobile websites, shown inside Locturne with the short-video parts
 * taken out (docs/FEEDS_ONLY.md). Friends, DMs, posts and stories stay; Reels, Explore and Shorts don't.
 *
 * Two layers, both driven by the data below:
 * - **Addresses (the reliable layer).** Every page change is judged by `judgeUrl`: full loads by the
 *   web view (`onShouldStartLoadWithRequest`), the sites' own in-page route changes by the page
 *   script (page-script.ts), which gets these same rules as JSON. Addresses rarely change, so a
 *   redesign shows a stray thumbnail at worst, never a Reels feed.
 * - **Hiding (the fragile layer).** CSS that hides the links and shelves leading there, matched on
 *   links and element names, never on the sites' scrambled class names.
 *
 * Kept as plain data (regex sources, selectors), not functions: Hermes doesn't keep a function's
 * source, so the page script can't be built from `toString()`.
 */

export type FeedSiteId = 'instagram' | 'youtube';

export type FeedSite = {
  id: FeedSiteId;
  name: string;
  /** Where the site opens, and where a blocked page goes back to when there's nothing to go back to. */
  home: string;
  /** Hosts that stay inside Locturne (each also covers its subdomains). Anything else opens in Safari. */
  hosts: string[];
  /** Paths (regex sources, matched on the pathname) that are always fine, checked before `block`. */
  allow: string[];
  /** Paths that never open here. */
  block: string[];
  /** CSS selectors hidden on every page (`:has()` works: WebKit since iOS 15.4). */
  hide: string[];
  /**
   * The site's hand-offs to its own app: link schemes, redirect hosts, and its App Store id. The app
   * is the thing that's blocked, so these never leave Locturne (they'd land on a shield).
   */
  app: { schemes: string[]; hosts: string[]; storeId: string };
};

export const FEED_SITES: Record<FeedSiteId, FeedSite> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    home: 'https://www.instagram.com/',
    // Facebook's hosts: "Log in with Facebook", and Meta's account centre.
    hosts: ['instagram.com', 'facebook.com', 'meta.com'],
    allow: [
      // Search: a search box and recent searches. The grid under it lives at /explore/ itself.
      '^/explore/search(/|$)',
    ],
    block: [
      // The Reels tab (/reels/), one reel (/reel/<id>, which scrolls on into the next), the newer
      // username-first form (/<name>/reel/<id>), and a profile's Reels tab (/<name>/reels/).
      '(^|/)reels?(/|$)',
      // Explore: the grid of strangers' reels.
      '^/explore(/|$)',
    ],
    hide: [
      'a[href="/reels/"]',
      'a[href^="/reels/"]',
      'a[href="/explore/"]',
      // A reel in the home feed, and suggested-reel shelves.
      'article:has(a[href*="/reel/"])',
      'article:has(a[href*="/reels/"])',
      // A profile's Reels tab.
      'a[href$="/reels/"]',
    ],
    // Logged out, every grid tap goes through applink.instagram.com (seen 2026-11-28).
    app: { schemes: ['instagram:'], hosts: ['applink.instagram.com'], storeId: '389801252' },
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    home: 'https://m.youtube.com/',
    // Google's sign-in, and its cookie-consent page in some countries.
    hosts: ['youtube.com', 'accounts.google.com', 'consent.google.com', 'consent.youtube.com'],
    allow: [],
    // Shorts (/shorts/<id>), and a channel's Shorts tab (/@name/shorts).
    block: ['(^|/)shorts(/|$)'],
    hide: [
      // The Shorts tab in the bottom bar, and its chip in filters.
      'ytm-pivot-bar-item-renderer:has(.pivot-shorts)',
      'ytm-pivot-bar-item-renderer:has(a[href^="/shorts"])',
      // Shorts shelves and single Shorts in the feed, search and channels.
      'ytm-reel-shelf-renderer',
      // Search's Shorts shelf (seen 2026-11-28): a grid of Shorts cards.
      'grid-shelf-view-model:has(ytm-shorts-lockup-view-model)',
      'grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)',
      'grid-shelf-view-model:has(a[href^="/shorts/"])',
      'ytm-shorts-lockup-view-model',
      'ytm-shorts-lockup-view-model-v2',
      'ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model)',
      'ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model-v2)',
      'ytm-rich-item-renderer:has(a[href^="/shorts/"])',
      'ytm-video-with-context-renderer:has(a[href^="/shorts/"])',
      'ytm-compact-video-renderer:has(a[href^="/shorts/"])',
      // A channel's Shorts tab: a link on some layouts, a tab named in English on others (seen
      // 2026-11-28). In another language the tab stays, and its address is still blocked.
      'a[href$="/shorts"]',
      'yt-tab-shape[tab-title="Shorts"]',
    ],
    app: { schemes: ['youtube:', 'vnd.youtube:', 'youtubeapp:'], hosts: [], storeId: '544007664' },
  },
};

export const FEED_SITE_IDS = Object.keys(FEED_SITES) as FeedSiteId[];

/**
 * `stay`: open it here. `block`: a short-video page. `app`: a hand-off to the site's own (blocked) app.
 * `outside`: another site or app, for iOS to open.
 */
export type UrlVerdict = 'stay' | 'block' | 'app' | 'outside';

function onHost(host: string, hosts: string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return hosts.some((base) => h === base || h.endsWith('.' + base));
}

/** Whether a path is one of the site's short-video pages. */
export function blockedPath(site: FeedSite, path: string): boolean {
  if (site.allow.some((source) => new RegExp(source, 'i').test(path))) return false;
  return site.block.some((source) => new RegExp(source, 'i').test(path));
}

/**
 * A web address's parts, by hand: React Native's `URL` is a partial stand-in (it doesn't throw on a
 * bad address, and has no `searchParams.get` on every version), and this runs there.
 */
export function splitUrl(url: string): { protocol: string; host: string; path: string; query: string } | null {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim());
  if (!scheme) return null;
  const protocol = scheme[1].toLowerCase() + ':';
  if (protocol !== 'http:' && protocol !== 'https:') return { protocol, host: '', path: '', query: '' };
  const parts = /^https?:\/\/(?:[^@/?#]*@)?([^:/?#]+)(?::\d+)?([^?#]*)(?:\?([^#]*))?/i.exec(url.trim());
  if (!parts) return null;
  return { protocol, host: parts[1].toLowerCase(), path: parts[2] || '/', query: parts[3] ?? '' };
}

function queryParam(query: string, name: string): string | null {
  for (const pair of query.split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key !== name) continue;
    try {
      return decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * What to do with a top-level page change to `url`. Pages that aren't web pages (`about:blank`,
 * `blob:`, `data:`) stay: the sites use them inside their own pages. App links (`instagram://`,
 * `mailto:`) go outside, to whatever iOS opens them with.
 */
export function judgeUrl(site: FeedSite, url: string): UrlVerdict {
  const parsed = splitUrl(url);
  if (!parsed) return 'block';
  if (parsed.protocol === 'about:' || parsed.protocol === 'blob:' || parsed.protocol === 'data:') return 'stay';
  if (site.app.schemes.includes(parsed.protocol)) return 'app';
  if (parsed.protocol === 'itms-apps:' || parsed.protocol === 'itms-appss:') return url.includes('id' + site.app.storeId) ? 'app' : 'outside';
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'outside';
  if (onHost(parsed.host, site.app.hosts)) return 'app';
  if (onHost(parsed.host, ['apps.apple.com', 'itunes.apple.com'])) return parsed.path.includes('id' + site.app.storeId) ? 'app' : 'outside';
  // Instagram and Facebook wrap outside links in a redirect: judge where it's really going.
  if (parsed.host === 'l.instagram.com' || parsed.host === 'l.facebook.com') {
    const target = queryParam(parsed.query, 'u');
    if (target) return judgeUrl(site, target);
  }
  if (!onHost(parsed.host, site.hosts)) return 'outside';
  return blockedPath(site, parsed.path) ? 'block' : 'stay';
}
