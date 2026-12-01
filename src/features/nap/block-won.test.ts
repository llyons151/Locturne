/// <reference types="node" />

/**
 * The Block now victory (block-won.ts) on the simulated phone: due once a block has run its whole
 * length, never for one ended early, never twice. Needs `--experimental-test-module-mocks`.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { simDevice } from '../../lib/sim-device.ts';

const device = simDevice();
mock.module('react-native-device-activity', { namedExports: device.exports });
const pushed: unknown[] = [];
mock.module('expo-router', { namedExports: { router: { push: (to: unknown) => pushed.push(to) } } });

const lc = await import('../../lib/lock-controller.ts');
const st = await import('../../lib/screen-time.ts');
const { blockLength, blockLine, dueBlockWin, markBlockWinShown, openBlockWon } = await import('./block-won.ts');

const at = (hour: number, minute = 0) => new Date(2026, 10, 27, hour, minute);
function clock(date: Date) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: date });
}
beforeEach(() => {
  device.reset();
  pushed.length = 0;
});
afterEach(() => mock.timers.reset());

async function block(minutes: number) {
  clock(at(14, 10));
  lc.settleSubscription(true, at(14, 10));
  device.exports.setFamilyActivitySelectionId({ id: 'block', familyActivitySelection: 'insta,tiktok' });
  return st.startNap('block', minutes);
}

test('not due while the block is still running', async () => {
  await block(130);
  clock(at(16, 19));
  assert.equal(dueBlockWin(), null);
});

test('due once it has run its whole length, with the length and the picks', async () => {
  const nap = await block(130);
  clock(at(16, 21));
  st.getNap(); // Home tidying the ended nap up doesn't lose the victory.
  const win = dueBlockWin();
  assert.ok(win);
  assert.equal(win.end - win.start, nap.end - nap.start);
  assert.equal(win.picks, 2);
  assert.equal(blockLength(win.end - win.start), '2h 10m');
  assert.equal(blockLine(win), 'All 2 picks slept the whole time.');
});

test('opens once: shown, it never comes back', async () => {
  await block(30);
  clock(at(15, 0));
  assert.equal(openBlockWon(), true);
  assert.equal(openBlockWon(), false, 'Home refocusing before it shows');
  markBlockWinShown();
  assert.equal(dueBlockWin(), null);
  assert.equal(pushed.length, 1);
});

test('a block ended early (a pass) has no victory', async () => {
  await block(60);
  clock(at(14, 30));
  st.endNap();
  clock(at(15, 30));
  assert.equal(dueBlockWin(), null);
});

test('a block escaped by turning Screen Time access off has no victory', async () => {
  await block(60);
  clock(at(14, 30));
  // What getProtection notes when it finds access off (screen-time.ts `noteAccessOff`).
  st.sharedSet('locturne.accessOffAt', Date.now());
  clock(at(15, 30));
  assert.equal(dueBlockWin(), null);
  assert.equal(openBlockWon(), false);
});

test('access seen off before the block began keeps its victory', async () => {
  clock(at(13, 0));
  st.sharedSet('locturne.accessOffAt', Date.now());
  await block(60);
  clock(at(15, 30));
  assert.ok(dueBlockWin());
});

test('lengths read like the timer', () => {
  assert.equal(blockLength(45 * 60_000), '45m');
  assert.equal(blockLength(3 * 3_600_000), '3h');
  assert.equal(blockLine({ list: 'night', picks: 0 }), 'Bedtime apps asleep the whole time.');
  assert.equal(blockLine({ list: 'block', picks: 1 }), 'Your pick slept the whole time.');
});
