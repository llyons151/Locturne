import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { pageScript } from './page-script.ts';
import { blockedPath, FEED_SITES, judgeUrl } from './sites.ts';

const ig = FEED_SITES.instagram;
const yt = FEED_SITES.youtube;

test('Instagram: friends, DMs, posts and stories stay; Reels and Explore are blocked', () => {
  for (const url of [
    'https://www.instagram.com/',
    'https://www.instagram.com/direct/inbox/',
    'https://www.instagram.com/direct/t/1234567890/',
    'https://www.instagram.com/stories/someone/3141592653/',
    'https://www.instagram.com/p/Cabc123/',
    'https://www.instagram.com/someone/',
    'https://www.instagram.com/explore/search/',
    'https://www.instagram.com/accounts/login/?next=%2F',
    'https://instagram.com/',
  ]) assert.equal(judgeUrl(ig, url), 'stay', url);
  for (const url of [
    'https://www.instagram.com/reels/',
    'https://www.instagram.com/reels/Cxyz/',
    'https://www.instagram.com/reel/Cxyz/',
    'https://www.instagram.com/REEL/Cxyz/',
    'https://www.instagram.com/explore/',
    'https://www.instagram.com/explore/tags/cats/',
    'https://www.instagram.com/someone/reels/',
    'https://www.instagram.com/someone/reel/Cxyz/',
    'https://www.instagram.com/explore/locations/',
  ]) assert.equal(judgeUrl(ig, url), 'block', url);
  // Usernames that only start like "reel" are people.
  for (const path of ['/reelsfan/', '/reel_life/', '/someone/p/Cabc/', '/someone/tagged/'])
    assert.equal(blockedPath(ig, path), false, path);
});

test('YouTube: videos and subscriptions stay; Shorts are blocked', () => {
  for (const url of [
    'https://m.youtube.com/',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://m.youtube.com/feed/subscriptions',
    'https://m.youtube.com/@channel',
    'https://accounts.google.com/ServiceLogin',
  ]) assert.equal(judgeUrl(yt, url), 'stay', url);
  for (const url of ['https://m.youtube.com/shorts/abc123', 'https://www.youtube.com/shorts', 'https://youtube.com/shorts/', 'https://m.youtube.com/@MrBeast/shorts', 'https://m.youtube.com/channel/UC123/shorts?view=0'])
    assert.equal(judgeUrl(yt, url), 'block', url);
  // A video whose name only starts like "shorts" isn't one.
  assert.equal(blockedPath(yt, '/shortstack'), false);
  assert.equal(blockedPath(yt, '/@shorts'), false);
  assert.equal(blockedPath(yt, '/@shortsfan/videos'), false);
});

test('other sites and app links go outside; redirect wrappers are judged by where they lead', () => {
  assert.equal(judgeUrl(ig, 'https://example.com/'), 'outside');
  assert.equal(judgeUrl(ig, 'https://notinstagram.com/'), 'outside');
  assert.equal(judgeUrl(ig, 'instagram://user?username=x'), 'app');
  assert.equal(judgeUrl(ig, 'https://applink.instagram.com/instagram/?ig_mid=x'), 'app');
  assert.equal(judgeUrl(ig, 'https://apps.apple.com/us/app/instagram/id389801252'), 'app');
  assert.equal(judgeUrl(ig, 'itms-apps://apps.apple.com/app/id389801252'), 'app');
  assert.equal(judgeUrl(ig, 'https://apps.apple.com/us/app/locturne/id123'), 'outside');
  assert.equal(judgeUrl(yt, 'vnd.youtube://watch?v=x'), 'app');
  assert.equal(judgeUrl(yt, 'youtube://www.youtube.com/watch?v=x'), 'app');
  assert.equal(judgeUrl(ig, 'mailto:a@b.co'), 'outside');
  assert.equal(judgeUrl(ig, 'https://l.instagram.com/?u=https%3A%2F%2Fexample.com%2F'), 'outside');
  assert.equal(judgeUrl(ig, 'https://l.instagram.com/?u=https%3A%2F%2Fwww.instagram.com%2Freel%2Fx%2F'), 'block');
  assert.equal(judgeUrl(ig, 'about:blank'), 'stay');
  assert.equal(judgeUrl(ig, 'not a url'), 'block');
});

/** Runs the page script in a pretend page and records what it does. */
function runPage(site = ig, href = 'https://www.instagram.com/', storage = new Map<string, string>()) {
  const posted: string[] = [];
  const replaced: string[] = [];
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const location = {
    href,
    get pathname() { return new URL(this.href).pathname; },
    get host() { return new URL(this.href).host; },
    replace(to: string) { replaced.push(to); this.href = to; },
  };
  const appended: unknown[] = [];
  const document = {
    head: { appendChild: (n: unknown) => appended.push(n) },
    documentElement: { style: { visibility: '' } },
    getElementById: () => (appended.length ? {} : null),
    createElement: () => ({}),
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners['doc:' + type] ??= []).push(fn),
  };
  const stack = [href];
  const history = {
    get length() { return stack.length; },
    pushState(_s: unknown, _t: string, url: string) { location.href = new URL(url, location.href).href; stack.push(location.href); },
    replaceState(_s: unknown, _t: string, url: string) { location.href = new URL(url, location.href).href; stack[stack.length - 1] = location.href; },
    back() { stack.pop(); location.href = stack[stack.length - 1]; for (const fn of listeners['win:popstate'] ?? []) fn({}); },
  };
  const sessionStorage = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) };
  const window: Record<string, unknown> = {
    ReactNativeWebView: { postMessage: (m: string) => posted.push(m) },
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners['win:' + type] ??= []).push(fn),
  };
  runInNewContext(pageScript(site), {
    window, document, history, location, URL, sessionStorage, setTimeout: () => 0,
    MutationObserver: class { observe() {} },
  });
  const tap = (hrefAttr: string) => {
    let prevented = false;
    const a = { getAttribute: () => hrefAttr };
    const event = { target: { closest: () => a }, preventDefault: () => { prevented = true; }, stopImmediatePropagation() {} };
    for (const fn of listeners['doc:click'] ?? []) fn(event);
    return prevented;
  };
  return { posted, replaced, appended, history, location, tap, document, stack };
}

test('page script: hides with one style sheet, stops taps on Reels, lets DMs through', () => {
  const page = runPage();
  assert.equal(page.appended.length, 1);
  assert.equal(page.tap('/reels/'), true);
  assert.equal(page.tap('/reel/Cxyz/'), true);
  assert.equal(page.tap('/direct/inbox/'), false);
  assert.equal(page.tap('https://example.com/reels/'), false, 'another site is the web view’s call');
  assert.equal(page.posted.length, 2);
  assert.deepEqual(JSON.parse(page.posted[0]), { type: 'blocked', path: '/reels/' });
});

test('page script: a step into Reels goes back, without a reload', () => {
  const page = runPage();
  page.history.pushState(null, '', '/direct/inbox/');
  page.history.pushState(null, '', '/reels/');
  assert.equal(page.location.href, 'https://www.instagram.com/direct/inbox/');
  assert.deepEqual(page.stack, ['https://www.instagram.com/', 'https://www.instagram.com/direct/inbox/']);
  assert.equal(page.replaced.length, 0);
});

test('page script: a route swap into Reels loads the last good page', () => {
  const page = runPage();
  page.history.pushState(null, '', '/direct/inbox/');
  page.history.replaceState(null, '', '/reel/Cxyz/');
  assert.deepEqual(page.replaced, ['https://www.instagram.com/direct/inbox/']);
});

test('page script: a site that keeps landing on Reels gets home once, then a blank page, never a loop', () => {
  const storage = new Map<string, string>();
  const outcomes = [];
  for (let i = 0; i < 6; i++) {
    const page = runPage(ig, 'https://www.instagram.com/reels/', storage);
    outcomes.push(page.replaced[0] ?? (page.document.documentElement.style.visibility === 'hidden' ? 'blank' : 'none'));
  }
  assert.deepEqual(outcomes, [
    'https://www.instagram.com/', 'https://www.instagram.com/', 'https://www.instagram.com/', 'https://www.instagram.com/',
    'blank', 'blank',
  ]);
});

test('page script: opened straight onto a blocked page, it goes home', () => {
  const page = runPage(yt, 'https://m.youtube.com/shorts/abc');
  assert.deepEqual(page.replaced, ['https://m.youtube.com/']);
});
