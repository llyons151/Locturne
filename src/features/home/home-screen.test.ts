/// <reference types="node" />
/**
 * Home's hero and action, rendered from home-screen.tsx with its stores mocked: the status
 * Home picks for a night that's switched off.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import { runInNewContext } from 'node:vm';

import { clockLabel } from '../../lib/shield-copy.ts';
import * as awakeLine from './awake-line.ts';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
type Tree = { type: unknown; props: Record<string, any>; children: Tree[] };
type Hero = { title: string; body: string; aside?: string };

const code = babel.transformSync(readFileSync(new URL('./home-screen.tsx', import.meta.url), 'utf8'), {
  filename: 'home-screen.tsx',
  configFile: false,
  babelrc: false,
  presets: ['@babel/preset-typescript'],
  plugins: [['@babel/plugin-transform-react-jsx', { runtime: 'classic' }], '@babel/plugin-transform-modules-commonjs'],
}).code;

type Setup = {
  now: Date;
  phase?: string;
  blockNowUntil?: Date | null;
  always?: number;
  health?: Record<string, unknown>;
  /** Tonight's night is switched on in the routine. */
  tonightOn?: boolean;
  /** The next night that's on (`nextNightOn`), when it isn't tonight. */
  nextOn?: Date | null;
  /** A night lock is scheduled (`nightLockArmed`). */
  armed?: boolean;
  /** An emergency unlock paused the night until then (`getNightPause`). */
  pause?: Date | null;
  /** Apps on the bedtime list now (`selectionSize('night')`). */
  night?: number;
  /** A waiting bedtime-list change: when it lands and how many apps it leaves. */
  change?: { at: Date; size: number } | null;
  /** What the morning walk reads while it's on (`useMorningWalk`). */
  walk?: Record<string, unknown>;
  /** This morning's proof (`useHomeState`). */
  proof?: { morningKey: string; kind: string; at: number } | null;
  /** When the lock next changes (the wake-up at night); an hour from `now` when left out. */
  nextChange?: Date;
  /** The routine's wake-up method. */
  method?: string;
  /** That wake-up's permission is off (`useWakeAccess`). */
  wakeRefused?: boolean;
  /** Scan a code picked with no code saved. */
  noCode?: boolean;
};

/** Renders Home once and returns what it hands HomeContent. */
function home({
  now,
  phase = 'day',
  blockNowUntil = null,
  always = 0,
  health = {},
  tonightOn = true,
  nextOn,
  pause = null,
  armed = true,
  night = 3,
  change = null,
  walk = { kind: 'counting', steps: 64, goal: 200 },
  method = 'steps',
  proof = null,
  nextChange,
  wakeRefused = false,
  noCode = false,
}: Setup) {
  const react = {
    createElement: (type: unknown, props: Record<string, any>, ...children: Tree[]) => ({ type, props: props ?? {}, children }),
    useEffect() {},
    useState: (v: unknown) => [typeof v === 'function' ? (v as () => unknown)() : v, () => {}],
  };
  const lock = { phase, morningKey: '2026-10-09', nextChange: nextChange ?? new Date(now.getTime() + 3_600_000), blockNowUntil };
  const mocks: Record<string, unknown> = {
    react,
    'expo-router': { router: { push() {} }, useIsFocused: () => true },
    'react-native': {
      Linking: { openSettings() {}, openURL: async () => {} },
      StyleSheet: { create: (s: unknown) => s },
      useWindowDimensions: () => ({ width: 390 }),
      View: 'View',
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/components/app-tabs': { useTabBarInset: () => 0 },
    '@/hooks/use-health': { useHealth: () => [{ protection: 'on', level: 'ok', title: '', detail: '', ...health }] },
    '@/lib/emergency': {
      getNightPause: () => pause,
      heldPhase: (p: string) => (p === 'night' && pause ? 'day' : p),
      pauseWording: () => ({ morning: 'tomorrow morning', resumes: new Date(2026, 9, 10, 23), weekday: null }),
    },
    '@/lib/lock-controller': {
      lapseStillCovers: () => null,
      nextBedtime: () => new Date(2026, 9, 9, 23),
      subscriptionEnded: () => false,
    },
    '@/lib/lock-state': { dateKey: () => '2026-10-09' },
    '@/lib/morning-proof': { getMorningsWon: () => 0, getProofs: () => [] },
    '@/lib/streak': { getStreak: () => 0 },
    '@/lib/purchases': { manageSubscriptions: async () => true },
    '@/lib/routine': { pushupGoalOf: () => 20, danceGoalOf: () => 10, pullupGoalOf: () => 5, benchGoalOf: () => 10, getRoutineChange: () => null, nightWasOn: () => true, nextNightOn: (d: Date) => (nextOn === undefined ? d : nextOn), nightAt: () => ({ on: tonightOn }) },
    '@/lib/scan-code': { methodInUse: (m: string) => m, morningMethod: (m: string) => m, getScanCode: () => (noCode ? null : { kind: 'qr' }), onScanCodeChange: () => () => {} },
    '@/lib/scan': { getScanEditRefusal: () => (phase === 'day' ? null : 'asleep') },
    '@/lib/screen-time': {
      sharedGet: () => undefined,
      sharedSet() {},
      bedtimeAppCount: () => night,
      nightPickCount: () => night,
      nightPickCountAfterChange: () => (change ? change.size : night),
      isScreenTimeAvailable: () => true,
      isStoodDown: () => false,
      nightLockArmed: () => armed,
      selectionSize: (list: string) => (list === 'always' ? always : list === 'night' ? night : 0),
      listChangeLandsAt: () => (change ? { at: change.at, waitsForOpen: false, sleepsFirst: false } : null),
      selectionSizeAfterChange: () => (change ? change.size : night),
      shownSelection: () => ({ id: 'night', size: night }),
      peekNap: () => null,
    },
    '@/lib/websites': { getSites: () => [] },
    '@/lib/shield-copy': { clockLabel },
    '@/theme': { Gap: {}, Space: {} },
    './awake-line': awakeLine,
    './home-content': { HomeContent: 'HomeContent' },
    './loc': { LocCue: 'LocCue', markLocSaid() {} },
    './night-meter': { bigClock: (m: number) => ({ value: String(m), unit: '' }), duration: (m: number) => `${m} min`, useMinute: () => now, useMinuteClock: () => [now, () => {}] },
    './review-prompt': { useReviewPrompt() {} },
    './use-visit': { useVisit: () => 0 },
    './use-loc-mind': { useLocMind: () => ({ proud: false, wary: 0, moment: null }) },
    './use-moon-sink': { useMoonSink() {} },
    '../moons/moon-tap': { MoonTap: 'MoonTap' },
    '../moons/moon-collection': { moonTapped: () => true },
    './catch-up': { useCatchingUp: () => false },
    './use-morning-walk': { useMorningWalk: (on: boolean) => (on ? walk : null) },
    './walk-request': { askWalk() {}, useWalkRequest: () => null },
    './use-wake-access': { useWakeAccess: (_m: string, live: boolean) => ({ off: live && wakeRefused, asking: false, fix() {}, settings: false }) },
    './wake-access-words': { wakeAccessHero: (m: string) => ({ title: `${m} access off`, body: 'apps won’t wake' }), wakeFixLabel: (settings: boolean) => (settings ? 'Open Settings' : 'Continue') },
    'expo-keep-awake': { useKeepAwake() {} },
    './morning': { scanMorning: () => morningOf('scan', true), WALK_INSTEAD },
    './use-morning-place': { useMorningPlace: (on: boolean, w: unknown) => (on ? morningOf('place', w) : null) },
    './use-morning-downtime': {
      // Step away has no walk instead: its hook gets no walk, and its morning offers none.
      useMorningDowntime: (on: boolean) => (on ? { ...morningOf('downtime', null), alt: undefined } : null),
    },
    './use-morning-pushups': {
      useMorningPushups: (on: boolean, _goal: number, _morning: string, exercise = 'pushups') =>
        on ? { morning: { ...morningOf(exercise, _goal), meter: exercise === 'pushups' ? { value: '3', caption: 'of 20 push-ups', progress: 0.15 } : undefined }, camera: null } : null,
    },
    '../dev/wake-lab/wake-preview': { pretendMethod: () => null, pretendNightEnd: () => null, useWakePreview: () => ({ won: null }) },
    '../dev/state-lab/app-states': { useHomeMock: () => null },
    '../nap/nap-hold': { useNapLookHeld: () => false },
    '../nap/block-won': { openBlockWon: () => false, blockWonInMs: () => 900 },
    '../dev/state-lab/mock-bar': { MockBar: 'MockBar', MockSwipe: 'MockSwipe' },
    './use-home-state': { useHomeState: () => ({ lock, routine: { method, morningStart: 7 * 60, stepGoal: 200 }, proof }) },
    './week': { weekDays: () => [] },
  };
  const exports = {} as { HomeScreen: () => Tree };
  runInNewContext(code, { exports, require: (id: string) => mocks[id], React: react, __DEV__: false });
  const screen = exports.HomeScreen();
  const content = screen.children[0];
  const loc = screen.children[1];
  return {
    ...(content.props as {
      hero: Hero;
      action: { label: string };
      alt?: { label: string };
      icon?: { ios: string };
      meter?: { value: string; caption?: string; progress?: number; kicker?: string };
      look: string;
    }),
    mood: (loc.props as { mood: string }).mood,
    moonTap: screen.children.find((c) => c && c.type === 'MoonTap')?.props as { floor: number; arc: number } | undefined,
  };
}

/** A stand-in for a method's morning hook: names the method, and whether it got the walk. */
/** The hooks' "walk instead" placeholder, which Home turns into the real link. */
const WALK_INSTEAD = { label: 'Walk instead', onPress() {} };

function morningOf(name: string, walk: unknown) {
  const alt = WALK_INSTEAD;
  return {
    icon: { ios: `${name}.icon`, android: name },
    hero: { title: `${name} hero`, body: walk ? 'walk counted' : 'no walk' },
    meter: undefined,
    action: { label: `${name} action`, onPress() {} },
    alt,
  };
}

describe('Home on a night that’s switched off', () => {
  const now = new Date(2026, 9, 9, 22, 30);

  test('a Block now running leads, not "Nothing sleeps tonight"', () => {
    const props = home({ now, phase: 'off', blockNowUntil: new Date(2026, 9, 9, 23, 30) });
    assert.equal(props.hero.title, 'Your apps are asleep');
    assert.match(props.hero.body, /Your apps asleep until 11:30 pm\./);
    // Its own look (user 2026-11-28): the time until they wake, the top dimmed, a way to add apps.
    assert.equal(props.look, 'nap');
    assert.equal(props.meter?.kicker, 'Apps wake in');
    assert.equal(props.meter?.value, '60 min');
    assert.equal(props.action?.label, 'Add apps');
  });

  test('apps on the always list still sleep, and Home says so', () => {
    const { hero } = home({ now, phase: 'off', always: 3 });
    assert.equal(hero.title, 'Night off');
    assert.equal(hero.body, 'Bedtime apps awake tonight. Always-asleep apps still sleep.');
  });

  test('nothing on the always list and no Block now: nothing sleeps', () => {
    const { hero } = home({ now, phase: 'off' });
    assert.match(hero.body, /Nothing sleeps tonight/);
  });

  test('a Block now that ended no longer leads', () => {
    const { hero } = home({ now, phase: 'off', blockNowUntil: new Date(2026, 9, 9, 22) });
    assert.equal(hero.title, 'Night off');
  });
});

describe('Home by day when tonight is switched off', () => {
  test('says tonight is off and names the next night, not "Bedtime in" as if it were tonight', () => {
    // Friday 10:00, Friday and Saturday nights off: the next night that sleeps is Sunday 23:00.
    const { hero } = home({ now: new Date(2026, 9, 9, 10), tonightOn: false, nextOn: new Date(2026, 9, 11, 23) });
    assert.equal(hero.title, 'Tonight is off');
    assert.equal(hero.body, `Your next bedtime is ${clockLabel(23 * 60)} on Sunday.`);
    assert.doesNotMatch(`${hero.title} ${hero.body}`, /Bedtime in/);
  });

  test('the day after an emergency unlock, a pause still pending until tonight doesn’t hide that tonight is off', () => {
    // 01:00 Friday's emergency unlock resumes at Friday 23:00 (the next calendar bedtime),
    // but Friday and Saturday nights are off: Sunday 23:00 is the next night that sleeps.
    const { hero } = home({
      now: new Date(2026, 9, 9, 10),
      pause: new Date(2026, 9, 9, 23),
      tonightOn: false,
      nextOn: new Date(2026, 9, 11, 23),
    });
    assert.equal(hero.title, 'Tonight is off');
    assert.equal(hero.body, `Your next bedtime is ${clockLabel(23 * 60)} on Sunday.`);
  });

  test('every night off with apps on the always list: Home says they still sleep', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 10), tonightOn: false, nextOn: null, always: 2 });
    assert.equal(hero.title, 'No bedtime scheduled');
    assert.equal(hero.body, 'Every night is switched off. Always-asleep apps still sleep.');
  });

  test('every night off and nothing on the always list: nothing sleeps', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 10), tonightOn: false, nextOn: null });
    assert.equal(hero.body, 'Every night is switched off, so nothing sleeps.');
  });

  test('tonight off, no night lock armed, apps on the always list: they still sleep', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 10), tonightOn: false, nextOn: new Date(2026, 9, 11, 23), armed: false, always: 2 });
    assert.equal(hero.title, 'No bedtime scheduled');
    assert.equal(hero.body, 'Bedtime apps awake. Tonight is off. Always-asleep apps still sleep.');
  });

  test('a night that’s on still counts down', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 10) });
    assert.match(hero.title, /^Bedtime in/);
  });
});

describe('Home on a night an emergency unlock paused', () => {
  const now = new Date(2026, 9, 9, 23, 45);
  const pause = new Date(2026, 9, 10, 23);

  test('a Block now started after the unlock leads, not "Awake tonight"', () => {
    const { hero } = home({ now, phase: 'night', pause, blockNowUntil: new Date(2026, 9, 10, 0, 45) });
    assert.equal(hero.title, 'Your apps are asleep');
    assert.match(hero.body, /Your apps asleep until 12:45 am\./);
  });

  test('with no Block now, it says the apps are awake tonight', () => {
    const { hero } = home({ now, phase: 'night', pause });
    assert.equal(hero.title, 'Awake tonight');
  });
});

describe('Home with an armed night and an empty bedtime list', () => {
  test('by day, a removal waiting for bedtime: no "Bedtime in", and the action opens the Apps tab', () => {
    const { hero, action } = home({ now: new Date(2026, 9, 9, 14), change: { at: new Date(2026, 9, 9, 23), size: 0 }, always: 2 });
    assert.doesNotMatch(`${hero.title} ${hero.body}`, /Bedtime in|go to sleep/);
    assert.equal(hero.body, 'No bedtime apps picked, so nothing sleeps at bedtime. Always-asleep apps still sleep.');
    assert.equal(action.label, 'Pick bedtime apps');
  });

  test('at 23:30, after the empty list applied: not "Your apps are asleep"', () => {
    const { hero, action } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', night: 0 });
    assert.notEqual(hero.title, 'Your apps are asleep');
    assert.equal(hero.body, 'No bedtime apps picked, so nothing sleeps at bedtime.');
    assert.equal(action.label, 'Pick bedtime apps');
  });

  test('apps added back before bedtime: the countdown returns', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 14), night: 0, change: { at: new Date(2026, 9, 9, 23), size: 2 } });
    assert.match(hero.title, /^Bedtime in/);
  });

  test('a night with bedtime apps still says they are asleep', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night' });
    assert.equal(hero.title, 'Your apps are asleep');
  });
});

describe('Loc on Home', () => {
  test('sleeps through a held night, is groggy through the locked morning and up by day', () => {
    assert.equal(home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night' }).mood, 'asleep');
    assert.equal(home({ now: new Date(2026, 9, 10, 7, 5), phase: 'morning' }).mood, 'groggy');
    assert.equal(home({ now: new Date(2026, 9, 9, 14), phase: 'day' }).mood, 'awake');
  });

  test('a night an emergency unlock paused is not asleep', () => {
    assert.equal(home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', pause: new Date(2026, 9, 10, 23) }).mood, 'awake');
  });
});

describe('Home during a walk morning', () => {
  const now = new Date(2026, 9, 9, 7, 10);

  test('the live count is the hero, no Loc line under it, and nothing to press: no pass is offered', () => {
    const { hero, meter, action } = home({ now, phase: 'morning' });
    // Made in Home's own context, so it's copied out before comparing.
    // No "of 200 steps" caption: the line under the bar says how many are left (user 2026-10-28).
    assert.deepEqual({ ...meter }, { value: '64', progress: 0.32 });
    assert.equal(hero.title, '64 of 200 steps');
    assert.equal(hero.body, '136 more and your apps wake up.');
    assert.equal(hero.aside, undefined);
    assert.equal(action, null);
  });

  test('before the first reading it shows a dash, not zero', () => {
    const { meter } = home({ now, phase: 'morning', walk: { kind: 'counting', steps: null, goal: 200 } });
    assert.equal(meter?.value, '–');
  });

  test('Motion & Fitness off: says so and offers Settings, with no meter', () => {
    const { hero, meter, action } = home({ now, phase: 'morning', walk: { kind: 'denied' } });
    assert.equal(meter, undefined);
    assert.equal(hero.title, "I can't hear you walking");
    assert.equal(action.label, 'Open Settings');
  });

  test('by day there is no walk on Home, only the countdown to bedtime', () => {
    const { meter } = home({ now: new Date(2026, 9, 9, 13), phase: 'day' });
    assert.equal(meter?.kicker, 'Bedtime in');
  });
});

describe('Home during the other methods’ mornings', () => {
  const now = new Date(2026, 9, 9, 7, 10);

  test('dance runs on Home through the camera hook, with walking instead', () => {
    const { hero, icon, action, alt } = home({ now, phase: 'morning', method: 'dance' });
    assert.equal(hero.title, 'dance hero');
    assert.equal(icon?.ios, 'dance.icon');
    assert.equal(action.label, 'dance action');
    assert.equal(alt?.label, 'Walk 200 steps instead');
  });

  test('the place check-in and the scan are Home’s morning too', () => {
    for (const [method, name] of [['place', 'place'], ['scan', 'scan']]) {
      const { hero, action, meter } = home({ now, phase: 'morning', method });
      assert.equal(hero.title, `${name} hero`);
      assert.equal(hero.body, 'walk counted');
      assert.equal(action.label, `${name} action`);
      assert.equal(meter, undefined);
    }
  });

  test('push-ups are Home’s morning too, with the walk counted under them', () => {
    // They used to open the old wake page from Home's button (user, 2026-10-15).
    const { hero, action, alt } = home({ now, phase: 'morning', method: 'pushups' });
    assert.equal(hero.title, 'pushups hero');
    assert.equal(hero.body, 'walk counted');
    assert.equal(action.label, 'pushups action');
    assert.equal(alt?.label, 'Walk 200 steps instead');
  });

  test('Step away is Home’s morning too, with no walk instead: 200 steps would skip its timer', () => {
    const { hero, action, alt } = home({ now, phase: 'morning', method: 'downtime' });
    assert.equal(hero.title, 'downtime hero');
    assert.equal(action.label, 'downtime action');
    assert.equal(alt, undefined, 'no Walk 200 steps instead');
  });

  test('the walk’s own meter is the walk icon, and nothing else leaks in by day', () => {
    assert.equal(home({ now, phase: 'morning' }).icon?.ios, 'figure.walk');
    const day = home({ now: new Date(2026, 9, 9, 13), phase: 'day', method: 'dance' });
    assert.equal(day.icon, undefined);
    assert.equal(day.alt, undefined);
  });
});

describe('Home’s looks', () => {
  test('by day the countdown to bedtime is the big number, with no track', () => {
    const { look, meter } = home({ now: new Date(2026, 9, 9, 13) });
    assert.equal(look, 'day');
    assert.deepEqual([meter?.kicker, meter?.value, meter?.progress], ['Bedtime in', '600 min', undefined]);
  });

  test('the last hour fills a track toward bedtime', () => {
    const { look, meter } = home({ now: new Date(2026, 9, 9, 22, 30) });
    assert.equal(look, 'evening');
    assert.equal(meter?.progress, 0.5);
  });

  test('at night the wake time is the big number and the button is plain text', () => {
    const { look, meter, hero, action } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', nextChange: new Date(2026, 9, 10, 7) });
    assert.equal(look, 'night');
    assert.equal(meter?.kicker, 'Asleep until');
    assert.equal(hero.body, 'Phone down. They wake once you’re up and moving.');
    // Before midnight the locked morning is tomorrow's.
    assert.match(action.label, /^Tomorrow: /);
  });

  test('by day past midnight (a bedtime after 12), the morning ahead is this morning', () => {
    const { look, action } = home({ now: new Date(2026, 9, 10, 0, 30), nextChange: new Date(2026, 9, 10, 1) });
    assert.equal(look, 'evening');
    assert.equal(action.label, 'This morning: 200 steps at 7 am');
  });

  test('in the last hour before wake-up the countdown leads, and the morning is this morning', () => {
    const { look, meter, hero, action } = home({ now: new Date(2026, 9, 10, 6, 34), phase: 'night', nextChange: new Date(2026, 9, 10, 7) });
    assert.equal(look, 'night');
    assert.equal(meter?.kicker, 'Wake-up in');
    assert.equal(meter?.value, '26 min');
    assert.ok(meter?.progress !== undefined && Math.abs(meter.progress - 34 / 60) < 1e-9);
    assert.match(hero.body, /^Phone down\. Wake-up at .+\. They wake once you’re up and moving\.$/);
    // The line above gives the time, so the button just names the method.
    assert.match(action.label, /^This morning: /);
    assert.doesNotMatch(action.label, / at /);
  });

  test('a locked morning wears the morning look', () => {
    assert.equal(home({ now: new Date(2026, 9, 9, 7, 10), phase: 'morning', method: 'dance' }).look, 'morning');
  });

  test('Screen Time off takes over as a problem, even at night', () => {
    const { look } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', health: { protection: 'off', title: 'Off', detail: 'x' } });
    assert.equal(look, 'problem');
  });

  test('a morning won with a wake-up shows when they got up, for three hours', () => {
    const at = new Date(2026, 9, 9, 7, 6).getTime();
    const proof = { morningKey: '2026-10-09', kind: 'steps', at };
    const soon = home({ now: new Date(2026, 9, 9, 8), proof });
    assert.equal(soon.look, 'done');
    assert.equal(soon.meter?.kicker, 'Up at');
    assert.equal(home({ now: new Date(2026, 9, 9, 11), proof }).look, 'day');
  });

  test('a morning won late in the day hands over to the bedtime countdown in its last three hours', () => {
    const proof = { morningKey: '2026-10-09', kind: 'downtime', at: new Date(2026, 9, 9, 20, 10).getTime() };
    const late = home({ now: new Date(2026, 9, 9, 20, 15), proof });
    assert.equal(late.look, 'day');
    assert.equal(late.meter?.kicker, 'Bedtime in');
  });

  test('a pass is no win: the day stays the day', () => {
    const proof = { morningKey: '2026-10-09', kind: 'pass', at: new Date(2026, 9, 9, 7).getTime() };
    assert.equal(home({ now: new Date(2026, 9, 9, 8), proof }).look, 'day');
  });

  test('a paused night stays plain, with no countdown', () => {
    const { look, meter } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', pause: new Date(2026, 9, 10, 23) });
    assert.equal(look, 'plain');
    assert.equal(meter, undefined);
  });
});

describe('Home\'s moon opens your moons (features/moons)', () => {
  const cases: [string, Setup][] = [
    ['by day', { now: new Date(2026, 9, 9, 14), phase: 'day' }],
    ['at night', { now: new Date(2026, 9, 9, 23, 30), phase: 'night' }],
    ['during a walk morning', { now: new Date(2026, 9, 10, 7, 5), phase: 'morning' }],
  ];
  for (const [when, setup] of cases) {
    test(`the moon is a button ${when}, on the panel's edge, as tall as the moon showing`, () => {
      const { moonTap } = home(setup);
      assert.ok(moonTap, 'MoonTap rendered');
      assert.equal(moonTap.floor, 0);
      // The same arc Home keeps clear of its content (390pt wide in this test).
      assert.equal(moonTap.arc, 390 * 0.9 * 0.36);
    });
  }
});

describe('Home with the wake-up’s permission refused', () => {
  test('by day it says so instead of the countdown, offers to turn it on and a way to change the wake-up', () => {
    const { hero, action, alt, look } = home({ now: new Date(2026, 9, 9, 14), wakeRefused: true });
    assert.equal(hero.title, 'steps access off');
    assert.equal(action.label, 'Continue');
    assert.equal(alt?.label, 'Change wake-up');
    assert.equal(look, 'problem');
  });

  test('at night too, so it can be fixed before the morning', () => {
    const { hero, action } = home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', method: 'pushups', wakeRefused: true });
    assert.equal(hero.title, 'pushups access off');
    assert.equal(action.label, 'Continue');
  });

  test('Screen Time off still leads, and the morning keeps its own screen', () => {
    const off = home({ now: new Date(2026, 9, 9, 14), wakeRefused: true, health: { protection: 'off', title: 'Screen Time access is off.' } });
    assert.equal(off.hero.title, 'Screen Time access is off.');
    const morning = home({ now: new Date(2026, 9, 10, 7, 10), phase: 'morning', wakeRefused: true });
    assert.notEqual(morning.hero.title, 'steps access off');
  });

  test('nothing scheduled: no warning about a morning that won’t lock', () => {
    const { hero } = home({ now: new Date(2026, 9, 9, 14), armed: false, wakeRefused: true });
    assert.notEqual(hero.title, 'steps access off');
  });
});

describe('Home with a scan morning and no code yet', () => {
  // Onboarding no longer sets the code up (user 2026-11-24): Home asks for it once they're in.
  test('by day it says so and its button opens the code setup', () => {
    const { hero, action, alt, look } = home({ now: new Date(2026, 9, 9, 14), method: 'scan', noCode: true });
    assert.equal(hero.title, 'Code not set up.');
    assert.equal(hero.body, 'Until it is, 200 steps wakes your apps.');
    assert.equal(action.label, 'Set up your code');
    assert.equal(alt?.label, 'Change wake-up');
    assert.equal(look, 'problem');
  });

  test('not at night, when a code can’t be saved, nor once one is', () => {
    assert.notEqual(home({ now: new Date(2026, 9, 9, 23, 30), phase: 'night', method: 'scan', noCode: true }).hero.title, 'Code not set up.');
    assert.notEqual(home({ now: new Date(2026, 9, 9, 14), method: 'scan' }).hero.title, 'Code not set up.');
  });

  test('a refused permission or Screen Time off still leads', () => {
    assert.equal(home({ now: new Date(2026, 9, 9, 14), method: 'scan', noCode: true, wakeRefused: true }).hero.title, 'scan access off');
    const off = home({ now: new Date(2026, 9, 9, 14), method: 'scan', noCode: true, health: { protection: 'off', title: 'Screen Time access is off.' } });
    assert.equal(off.hero.title, 'Screen Time access is off.');
  });
});
