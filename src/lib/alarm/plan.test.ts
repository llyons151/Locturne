/// <reference types="node" />

/** The alarm's plan (alarm/plan.ts). Local times: the suite runs in several time zones. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BACKUP_GAPS_MIN, DEFAULT_ALARM_PREFS, HORIZON_DAYS, planRings, reconcile, ringTime, type AlarmPrefs, type PlanInput } from './plan.ts';
import { alarmSound, ALARM_SOUNDS } from './sounds.ts';

const routine = { bedtime: 23 * 60, morningStart: 7 * 60, activeNights: [0, 1, 2, 3, 4, 5, 6] };
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m);
const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  now: at(18, 15),
  prefs: { ...DEFAULT_ALARM_PREFS, on: true },
  routine,
  done: () => false,
  outOfBed: () => false,
  standingDown: false,
  ...over,
});

test('off, or stood down: nothing rings', () => {
  assert.deepEqual(planRings(base({ prefs: { ...DEFAULT_ALARM_PREFS, on: false, again: true } })), []);
  assert.deepEqual(planRings(base({ standingDown: true })), []);
});

test('one ring at each morning start ahead, soonest first', () => {
  const rings = planRings(base());
  assert.equal(rings[0].at, at(19, 7).getTime());
  assert.equal(rings[0].morningKey, '2026-11-19');
  assert.ok(rings.every((r) => r.kind === 'main'));
  assert.equal(rings.length, HORIZON_DAYS);
  for (let i = 1; i < rings.length; i++) assert.ok(rings[i].at > rings[i - 1].at);
});

test('a night that is off has no ring the morning after it', () => {
  // Off on Wednesday evenings: no ring on Thursday morning.
  const rings = planRings(base({ routine: { ...routine, activeNights: [0, 1, 2, 4, 5, 6] } }));
  assert.ok(!rings.some((r) => new Date(r.at).getDay() === 4));
  assert.ok(rings.some((r) => new Date(r.at).getDay() === 3));
});

test('a morning already won or freed never rings', () => {
  const rings = planRings(base({ done: (key) => key === '2026-11-19' }));
  assert.ok(!rings.some((r) => r.morningKey === '2026-11-19'));
  assert.equal(rings[0].morningKey, '2026-11-20');
});

test('"ring again" adds two backups to the next morning only', () => {
  const rings = planRings(base({ prefs: { ...DEFAULT_ALARM_PREFS, on: true, again: true } }));
  const backups = rings.filter((r) => r.kind === 'backup');
  assert.equal(backups.length, BACKUP_GAPS_MIN.length);
  assert.ok(backups.every((b) => b.morningKey === '2026-11-19'));
  assert.deepEqual(backups.map((b) => b.at), BACKUP_GAPS_MIN.map((g) => at(19, 7, g).getTime()));
});

test('during the morning: the ring has gone, the backups still to come stay until you are up', () => {
  const now = at(19, 7, 3);
  const rings = planRings(base({ now, prefs: { ...DEFAULT_ALARM_PREFS, on: true, again: true } }));
  assert.deepEqual(rings.filter((r) => r.morningKey === '2026-11-19').map((r) => r.kind), ['backup', 'backup']);
  const up = planRings(base({ now, prefs: { ...DEFAULT_ALARM_PREFS, on: true, again: true }, outOfBed: (k) => k === '2026-11-19' }));
  assert.ok(!up.some((r) => r.morningKey === '2026-11-19'));
  // Out of bed this morning doesn't move tomorrow's ring.
  assert.equal(up[0].morningKey, '2026-11-20');
});

test('reconcile keeps what matches, cancels the rest, adds what is missing', () => {
  const planned = planRings(base()).slice(0, 2);
  const set = [
    { ...planned[0], id: 'a' },
    { kind: 'main' as const, at: at(19, 6, 30).getTime(), morningKey: '2026-11-19', sound: planned[0].sound, id: 'old' },
  ];
  const { cancel, add, keep } = reconcile(set, planned);
  assert.deepEqual(cancel, ['old']);
  assert.deepEqual(keep.map((k) => k.id), ['a']);
  assert.deepEqual(add, [planned[1]]);
});

test('the ring time is that morning start', () => {
  assert.equal(ringTime(routine, '2026-11-19').getTime(), at(19, 7).getTime());
});

test('every ring carries the chosen sound; a new sound replaces the rings already set', () => {
  const prefs: AlarmPrefs = { on: true, again: true, sound: 'siren' };
  const rings = planRings(base({ prefs }));
  assert.ok(rings.every((r) => r.sound === 'locturne-alarm-siren.caf'));
  const set = planRings(base()).map((r, i) => ({ ...r, id: `old${i}` }));
  const { cancel, add, keep } = reconcile(set, rings);
  assert.equal(keep.length, 0);
  assert.equal(cancel.length, set.length);
  assert.equal(add.length, rings.length);
});

test('an unknown sound (an older save) rings with the default', () => {
  assert.equal(alarmSound(undefined).id, 'firebell');
  assert.equal(alarmSound('gone').file, 'locturne-alarm-firebell.caf');
  assert.equal(new Set(ALARM_SOUNDS.map((s) => s.file)).size, ALARM_SOUNDS.length);
});
