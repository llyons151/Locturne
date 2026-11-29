import assert from 'node:assert/strict';
import { test } from 'node:test';

import { feedLink, feedSiteFromTap, feedSiteParam, feedTap, isFeedTap, shieldFeedButtons, shieldFeedTaps } from './entry.ts';

test('each site has a link the route reads back', () => {
  assert.equal(feedLink('instagram'), 'locturne://feeds?site=instagram');
  assert.equal(feedSiteParam('youtube'), 'youtube');
  assert.equal(feedSiteParam(['instagram']), 'instagram');
  assert.equal(feedSiteParam('tiktok'), null);
  assert.equal(feedSiteParam(undefined), null);
});

test('a feed tap opens its own site, and the any tap opens Feeds as it is', () => {
  assert.equal(feedSiteFromTap(feedTap('youtube').identifier), 'youtube');
  const any = shieldFeedTaps().any;
  assert.ok(isFeedTap(any.identifier));
  assert.equal(feedSiteFromTap(any.identifier), null);
  assert.equal(isFeedTap('locturne.shieldTap'), false);
});

test('the shield buttons are keyed by the real apps’ bundle ids', () => {
  const buttons = shieldFeedButtons();
  assert.equal(buttons['com.burbn.instagram']?.site, 'instagram');
  assert.equal(buttons['com.google.ios.youtube']?.site, 'youtube');
  for (const [site, tap] of Object.entries(shieldFeedTaps())) {
    if (site !== 'any') assert.equal(tap.userInfo.url, `locturne://feeds?site=${site}`);
  }
});
