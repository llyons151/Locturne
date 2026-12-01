/// <reference types="node" />

/** The alarm's plan (alarm/plan.ts). Local times: the suite runs in several time zones. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { BACKUP_GAPS_MIN, DEFAULT_ALARM_PREFS, HORIZON_DAYS, planRings, reconcile, rehearsalRingPlan, ringTime, wallClockFor, type AlarmPrefs, type PlanInput } from './plan.ts';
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

test('during the morning: the ring that went off and the backups to come stay until you are up', () => {
  const now = at(19, 7, 3);
  const rings = planRings(base({ now, prefs: { ...DEFAULT_ALARM_PREFS, on: true, again: true } }));
  assert.deepEqual(rings.filter((r) => r.morningKey === '2026-11-19').map((r) => r.kind), ['main', 'backup', 'backup']);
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

test('a ring that may be sounding is kept, never set again, and let go an hour on', () => {
  const now = at(19, 7, 2);
  const planned = planRings(base({ now }));
  const sounding = planned.find((r) => r.morningKey === '2026-11-19')!;
  assert.equal(sounding.at, at(19, 7).getTime());
  // Set and sounding: kept, not cancelled (cancel stops it).
  const kept = reconcile([{ ...sounding, id: 'ringing' }], planned, now.getTime());
  assert.deepEqual(kept.cancel, []);
  assert.ok(!kept.add.includes(sounding));
  // Stopped already (iOS dropped it): not set again in the past.
  assert.ok(!reconcile([], planned, now.getTime()).add.includes(sounding));
  assert.ok(!planRings(base({ now: at(19, 8, 1) })).some((r) => r.morningKey === '2026-11-19'));
});

test('a waiting edit rings by its times from the morning after it takes over', () => {
  // Saved on the 18th at 15:00, waiting for 23:00: tomorrow on, up at 6:00 instead of 7:00.
  const pending = { routine: { ...routine, morningStart: 6 * 60 }, from: at(18, 23).getTime() };
  const rings = planRings(base({ pending }));
  assert.equal(rings[0].at, at(19, 6).getTime());
  assert.ok(rings.every((r) => new Date(r.at).getHours() === 6));
  // From bed (after the night started), the edit waits for the next bedtime: tomorrow stays 7:00.
  const later = { ...pending, from: at(19, 23).getTime() };
  const fromBed = planRings(base({ now: at(19, 1), pending: later }));
  assert.equal(fromBed[0].at, at(19, 7).getTime());
  assert.equal(fromBed[1].at, at(20, 6).getTime());
  // A night switched off by the edit doesn't ring.
  const off = planRings(base({ pending: { routine: { ...routine, activeNights: [0, 1, 2, 4, 5, 6] }, from: pending.from } }));
  assert.ok(!off.some((r) => new Date(r.at).getDay() === 4));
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

describe('rehearsalRingPlan', () => {
  const now = 1_000_000;
  const rehearsal = { end: now + 15 * 60_000 };
  test('alarm on: one ring at the rehearsal morning', () => {
    assert.deepEqual(rehearsalRingPlan({ now, alarmOn: true, rehearsal, set: null }), { cancel: false, scheduleAt: rehearsal.end });
  });
  test('alarm off: nothing, and a ring already set goes', () => {
    assert.deepEqual(rehearsalRingPlan({ now, alarmOn: false, rehearsal, set: null }), { cancel: false, scheduleAt: null });
    assert.deepEqual(rehearsalRingPlan({ now, alarmOn: false, rehearsal, set: { at: rehearsal.end } }), { cancel: true, scheduleAt: null });
  });
  test('already set for this morning: kept, even while it rings', () => {
    assert.deepEqual(rehearsalRingPlan({ now: rehearsal.end + 1, alarmOn: true, rehearsal, set: { at: rehearsal.end } }), { cancel: false, scheduleAt: null });
  });
  test('won, ended or gone: the ring is cancelled', () => {
    for (const r of [{ ...rehearsal, wonAt: now }, { ...rehearsal, endedAt: now }, null])
      assert.deepEqual(rehearsalRingPlan({ now, alarmOn: true, rehearsal: r, set: { at: rehearsal.end } }), { cancel: true, scheduleAt: null });
  });
  test('a new rehearsal replaces the old ring', () => {
    assert.deepEqual(rehearsalRingPlan({ now, alarmOn: true, rehearsal, set: { at: rehearsal.end - 60_000 } }), { cancel: true, scheduleAt: rehearsal.end });
  });
  test('a morning already past is never scheduled', () => {
    assert.deepEqual(rehearsalRingPlan({ now: rehearsal.end + 1, alarmOn: true, rehearsal, set: null }), { cancel: false, scheduleAt: null });
  });
});

test('a bedtime after midnight rings on the mornings the lock holds (the evening before)', () => {
  // Nights Sun–Thu, bed 00:30, up 08:00: Mon–Fri mornings are held, Sat and Sun aren't.
  const late = { bedtime: 30, morningStart: 8 * 60, activeNights: [0, 1, 2, 3, 4] };
  const rings = planRings(base({ now: at(1, 9), routine: late, prefs: { ...DEFAULT_ALARM_PREFS, on: true } }));
  const days = new Set(rings.filter((r) => r.kind === 'main').map((r) => new Date(r.at).getDay()));
  assert.deepEqual([...days].sort(), [1, 2, 3, 4, 5]);
});

describe('wallClockFor', () => {
  test('tomorrow 7:00 seen tonight: set by the wall clock', () => {
    assert.deepEqual(wallClockFor(at(3, 7).getTime(), at(2, 22).getTime()), { hour: 7, minute: 0 });
  });
  test('a backup at 7:05: wall clock too', () => {
    assert.deepEqual(wallClockFor(at(3, 7, 5).getTime(), at(2, 22).getTime()), { hour: 7, minute: 5 });
  });
  test('two mornings away: a fixed date', () => {
    assert.equal(wallClockFor(at(4, 7).getTime(), at(2, 22).getTime()), null);
  });
  test('later today: wall clock', () => {
    assert.deepEqual(wallClockFor(at(3, 7).getTime(), at(3, 6, 59).getTime()), { hour: 7, minute: 0 });
  });
});
