/// <reference types="node" />

/**
 * The widgets' timeline (widget-timeline.ts) read off the real lock rules. Runs with Screen Time
 * unavailable, so the default routine applies (bedtime 23:00, morning 07:00, every night, walk 200).
 */
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { fakeDeviceActivity } from './fake-device-activity.ts';

const fake = fakeDeviceActivity({ available: false });
mock.module('react-native-device-activity', { namedExports: fake.exports });

const { readLock, routineAt } = await import('./lock-controller.ts');
const { DEFAULT_ROUTINE } = await import('./routine.ts');
const { wakeShort, widgetTimeline } = await import('./widget-timeline.ts');

/** Local time: the tests run in several time zones. */
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m);
const secs = (d: Date) => Math.round(d.getTime() / 1000);

test('an afternoon steps to the night at bedtime, then the morning at its start', () => {
  const now = at(18, 15);
  const { entries } = widgetTimeline(now, readLock, routineAt, () => 4);
  assert.equal(entries[0].phase, 'day');
  assert.equal(entries[0].until, secs(at(18, 23)));
  assert.equal(entries[1].phase, 'night');
  assert.equal(entries[1].at, secs(at(18, 23, 0)) + 1);
  assert.equal(entries[1].until, secs(at(19, 7)));
  assert.equal(entries[1].wake, 'walk 200');
  assert.equal(entries[2].phase, 'morning');
});

test('entries join up, never cross, and stop within eight days', () => {
  const now = at(18, 15);
  const { entries, mornings } = widgetTimeline(now, readLock, routineAt, () => 4);
  assert.equal(mornings, 4);
  for (let i = 0; i < entries.length; i++) {
    assert.ok(entries[i].until > entries[i].at, `entry ${i} runs forwards`);
    if (i) assert.notEqual(entries[i].phase === entries[i - 1].phase && entries[i].wake === entries[i - 1].wake, true, `entry ${i} is a new stretch`);
  }
  assert.ok(entries.at(-1)!.at <= secs(now) + 8 * 24 * 3600);
});

test('the wake-up is said short for each method', () => {
  assert.equal(wakeShort(DEFAULT_ROUTINE), 'walk 200');
  assert.equal(wakeShort(DEFAULT_ROUTINE, 'pushups'), '10 push-ups');
  assert.equal(wakeShort(DEFAULT_ROUTINE, 'scan'), 'scan your code');
});
