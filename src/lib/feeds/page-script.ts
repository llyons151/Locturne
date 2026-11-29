/**
 * The script Feeds only puts into a site's page before the site's own code runs
 * (`injectedJavaScriptBeforeContentLoaded`, main frame only). Built from sites.ts's data, as text.
 *
 * It does three things:
 * 1. **Hides** the site's short-video links and shelves with one style sheet, put back if the site
 *    replaces the page's head.
 * 2. **Stops taps** on links to a blocked page before the site's router sees them (capture phase).
 * 3. **Catches route changes** the site makes itself (`history.pushState`, back and forward), which
 *    never reach the web view's `onShouldStartLoadWithRequest`: on a blocked path it goes back to the
 *    last page that was fine, or home.
 *
 * Each block posts `{ type: 'blocked', path }` to the app, which shows Loc's line. The app's own check
 * of full page loads (sites.ts `judgeUrl`) is the backstop if any of this breaks.
 */
import type { FeedSite } from './sites.ts';

export type PageMessage = { type: 'blocked'; path: string };

export function pageScript(site: FeedSite): string {
  const rules = JSON.stringify({ allow: site.allow, block: site.block, home: site.home });
  // One rule per selector: in a selector list, one WebKit doesn't know would drop the whole rule.
  const css = JSON.stringify(site.hide.map((selector) => `${selector} { display: none !important; }`).join('\n'));
  return `(function () {
  if (window.__locturneFeeds) return;
  window.__locturneFeeds = true;
  var rules = ${rules};
  var allow = rules.allow.map(function (s) { return new RegExp(s, 'i'); });
  var block = rules.block.map(function (s) { return new RegExp(s, 'i'); });
  function blocked(path) {
    for (var i = 0; i < allow.length; i++) if (allow[i].test(path)) return false;
    for (var j = 0; j < block.length; j++) if (block[j].test(path)) return true;
    return false;
  }
  function pathOf(href) {
    try { var u = new URL(href, location.href); return u.host === location.host ? u.pathname : null; } catch (e) { return null; }
  }
  function tell(path) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'blocked', path: path })); } catch (e) {}
  }

  // The hiding. A constructed sheet (WebKit 16.4+) can't be refused by the site's style-src policy
  // and survives the page's head being swapped; a <style> tag is the fallback. Either is put back if
  // the site takes it away. At document start there may be no <html> yet, so both wait for one.
  var css = ${css};
  var sheet = null;
  var tag = null;
  try {
    if (css && window.CSSStyleSheet && 'adoptedStyleSheets' in document) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
    }
  } catch (e) { sheet = null; }
  function keepStyle() {
    if (!css) return;
    try {
      if (sheet && document.adoptedStyleSheets.indexOf(sheet) === -1) document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
    } catch (e) {}
    var root = document.head || document.documentElement;
    if (!root || (tag && tag.isConnected)) return;
    tag = document.createElement('style');
    tag.id = 'locturne-feeds';
    tag.textContent = css;
    root.appendChild(tag);
  }
  try {
    keepStyle();
    new MutationObserver(keepStyle).observe(document, { childList: true, subtree: true });
  } catch (e) {}

  document.addEventListener('click', function (event) {
    var a = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!a) return;
    var path = pathOf(a.getAttribute('href'));
    if (path !== null && blocked(path)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      tell(path);
    }
  }, true);

  // Blocks in the last few seconds, kept across the reloads a block can cause. A site that keeps
  // landing on a blocked page (a redirect we don't know about) must not reload forever.
  var LOOP_KEY = 'locturneFeedsBlocks';
  function recentBlocks() {
    var now = Date.now();
    var times = [];
    try { times = JSON.parse(sessionStorage.getItem(LOOP_KEY) || '[]'); } catch (e) {}
    times = times.filter(function (t) { return now - t < 8000; });
    times.push(now);
    try { sessionStorage.setItem(LOOP_KEY, JSON.stringify(times)); } catch (e) {}
    return times.length;
  }

  var lastGood = blocked(location.pathname) ? rules.home : location.href;
  function leave(pushed) {
    var count = recentBlocks();
    // Looping: home once, and after that a blank page rather than a reload loop or the Reels.
    if (count > 4) { if (document.documentElement) document.documentElement.style.visibility = 'hidden'; return; }
    if (count > 3) { location.replace(rules.home); return; }
    // A step the site just pushed: back is instant, the site redraws the page before it. If the
    // site didn't take it, load the last good page.
    if (pushed && history.length > 1) {
      history.back();
      setTimeout(function () { if (blocked(location.pathname)) location.replace(lastGood); }, 1200);
      return;
    }
    location.replace(lastGood === location.href ? rules.home : lastGood);
  }
  function check(pushed) {
    if (!blocked(location.pathname)) {
      lastGood = location.href;
      if (document.documentElement) document.documentElement.style.visibility = '';
      return;
    }
    tell(location.pathname);
    leave(pushed);
  }
  ['pushState', 'replaceState'].forEach(function (name) {
    var original = history[name];
    history[name] = function () {
      var result = original.apply(this, arguments);
      check(name === 'pushState');
      return result;
    };
  });
  window.addEventListener('popstate', function () { check(false); });
  check(false);
})();
true;`;
}
