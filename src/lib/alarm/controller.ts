import * as Notifications from 'expo-notifications';
import { Pedometer } from 'expo-sensors';
import { AppState, Platform } from 'react-native';

import { AlarmKit, type AlarmAuth } from '../../../modules/alarm-kit';
import { onLockChange, pastLastPaid, readLock, routineAt } from '../lock-controller';
import { getPendingRoutine } from '../routine';
import { getProofs } from '../morning-proof';
import { getRehearsal, isScreenTimeAvailable, isStoodDown, nightPickCount, sharedGet, sharedRemove, sharedSet } from '../screen-time';
import { ALARMS_READY } from './flag';
import { DEFAULT_ALARM_PREFS, OUT_OF_BED_STEPS, planRings, reconcile, rehearsalRingPlan, ringTime, wallClockFor, type AlarmPrefs, type PlannedRing, type SetRing } from './plan';
import { alarmSound, type AlarmSoundId } from './sounds';

/**
 * The morning alarm, on the phone (docs/reports/Alarm and wake methods.md; plan.ts has the rules).
 * Everything here waits behind `ALARMS_READY` (flag.ts): until it's switched on, nothing is
 * scheduled, asked or shown.
 *
 * - **Where the rings live:** AlarmKit on iOS 26+ (modules/alarm-kit). Before 26, a time-sensitive
 *   notification with Loc's sound at each ring, honestly called a notification in the Routine.
 * - **When they're re-planned:** on every lock change (a proof, a pass, a routine edit, a lapse) and
 *   every time the app comes to the front. A morning won or freed drops its rings then.
 * - **Out of bed:** on each foreground during a morning, the pedometer's history since the ring is
 *   read; at `OUT_OF_BED_STEPS` the backups go. The camera wake-ups call `markOutOfBed` when they
 *   find you, which does the same.
 * - **"I'm up"** on the ring leaves a route; `takeImUpRoute` hands it to the app start, which opens
 *   the wake screen like a morning notification's tap.
 */

const PREFS_KEY = 'alarm.prefs';
const SET_KEY = 'alarm.set';
const OUT_OF_BED_KEY = 'alarm.outOfBed';
/** Set when a sync found the alarm on but its permission turned off in Settings, so it was switched off. */
const LOST_KEY = 'alarm.accessLost';
/** Notification ids for the older-iPhone rings. Not `locturne.`: `rescheduleNotifications` clears those. */
const NOTE_PREFIX = 'lalarm.';

const isIOS = () => Platform.OS === 'ios';

// --- Settings -------------------------------------------------------------------------------

export function getAlarmPrefs(): AlarmPrefs {
  const saved = { ...DEFAULT_ALARM_PREFS, ...(sharedGet<Partial<AlarmPrefs>>(PREFS_KEY) ?? {}) };
  return { ...saved, sound: alarmSound(saved.sound).id };
}

/** Where the rings would live on this phone. */
export type AlarmHome = 'alarmkit' | 'notification' | 'none';

export function alarmHome(): AlarmHome {
  if (!isIOS()) return 'none';
  return AlarmKit.isSupported() ? 'alarmkit' : 'notification';
}

export type AlarmSwitch = 'on' | 'off' | 'denied';

/**
 * Switches the alarm on or off. On asks the system first (AlarmKit's prompt, or notifications');
 * refused, it stays off and says so, for the Routine row to point at Settings.
 */
export async function setAlarmOn(on: boolean): Promise<AlarmSwitch> {
  if (!ALARMS_READY) return 'off';
  // The web preview (dev only): the rows work, nothing is scheduled.
  if (!isIOS()) {
    sharedSet(PREFS_KEY, { ...getAlarmPrefs(), on });
    return on ? 'on' : 'off';
  }
  if (on) {
    const allowed = alarmHome() === 'alarmkit' ? await askAlarmKit() : await askNotifications();
    if (!allowed) return 'denied';
  }
  sharedSet(PREFS_KEY, { ...getAlarmPrefs(), on });
  sharedRemove(LOST_KEY);
  await syncAlarms();
  return on ? 'on' : 'off';
}

/**
 * Was the alarm switched off because its permission was turned off in Settings (bug sweep 2026-11-30 #2)?
 * The alarm sheet then says so and points at Settings, instead of the tile still naming a sound that can't ring.
 */
export function alarmAccessLost(): boolean {
  if (!ALARMS_READY || !isIOS()) return false;
  // Checked live where it's free (AlarmKit), so it's right before the next sync has run, either way.
  if (alarmHome() === 'alarmkit') {
    const state = AlarmKit.authorizationState();
    return state === 'denied' && (getAlarmPrefs().on || sharedGet<boolean>(LOST_KEY) === true);
  }
  return sharedGet<boolean>(LOST_KEY) === true;
}

/** The alarm is on but iOS won't let it ring: switch it off and remember why. */
async function dropIfAccessGone(): Promise<void> {
  if (!getAlarmPrefs().on) return;
  const gone =
    alarmHome() === 'alarmkit'
      ? AlarmKit.authorizationState() === 'denied'
      : !(await Notifications.getPermissionsAsync().then((p) => p.granted, () => true));
  if (!gone) return;
  sharedSet(PREFS_KEY, { ...getAlarmPrefs(), on: false });
  sharedSet(LOST_KEY, true);
}

export async function setRingAgain(again: boolean): Promise<void> {
  if (!ALARMS_READY) return;
  sharedSet(PREFS_KEY, { ...getAlarmPrefs(), again });
  await syncAlarms();
}

/** The sound every ring uses from now on. Rings already set with another are replaced (plan.ts `reconcile`). */
export async function setAlarmSound(sound: AlarmSoundId): Promise<void> {
  if (!ALARMS_READY) return;
  sharedSet(PREFS_KEY, { ...getAlarmPrefs(), sound });
  await syncAlarms();
}

async function askAlarmKit(): Promise<boolean> {
  const state: AlarmAuth = AlarmKit.authorizationState();
  if (state === 'authorized') return true;
  if (state === 'denied') return false;
  return (await AlarmKit.requestAuthorization()) === 'authorized';
}

async function askNotifications(): Promise<boolean> {
  const now = await Notifications.getPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } })).granted;
}

// --- Planning -------------------------------------------------------------------------------

/** The rings this moment calls for (plan.ts), read off the lock and the routine. */
export function plannedRings(now = new Date()): PlannedRing[] {
  const lock = readLock(now);
  const outOfBed = sharedGet<string>(OUT_OF_BED_KEY);
  // A pass or emergency exit at night unlocks the morning with a proof, but the phase stays `night`
  // until morning start (audit 2026-11-30: the 7:00 ring still went off after a 2 am pass).
  const proven = new Set(getProofs().map((p) => p.morningKey));
  const nothingPicked = isScreenTimeAvailable() && nightPickCount() === 0;
  return planRings({
    now,
    prefs: getAlarmPrefs(),
    routine: routineAt(now),
    pending: getPendingRoutine(now),
    // This morning, once it's won or freed; any morning past the last paid one.
    // This morning: won, freed (a pass, nothing picked, not armed in time, a night that never ran) or off.
    // Every morning, while nothing is picked to sleep: there's nothing to get up for.
    done: (key) =>
      (key === lock.morningKey && (lock.phase === 'day' || lock.phase === 'off' || lock.morningUnlocked === true)) ||
      proven.has(key) ||
      nothingPicked ||
      pastLastPaid(key),
    outOfBed: (key) => key === outOfBed,
    standingDown: isStoodDown(),
  });
}

let queue: Promise<void> = Promise.resolve();

/** Sets, keeps and cancels rings until what's set matches the plan. Queued, so two never overlap. */
export function syncAlarms(now = new Date()): Promise<void> {
  if (!ALARMS_READY || !isIOS()) return Promise.resolve();
  const run = async () => {
    await dropIfAccessGone();
    const planned = plannedRings(now);
    if (alarmHome() === 'alarmkit') await applyAlarmKit(planned);
    else await applyNotifications(planned);
  };
  // A rehearsal's ring follows the same switch and sound (switched off: it goes too).
  syncRehearsalRing(now).catch(() => {});
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

/** A ring as remembered, and whether it went by the wall clock (`wallClockFor`). */
type KitRing = SetRing & { wall?: boolean };

async function applyAlarmKit(planned: PlannedRing[]) {
  // Rings iOS already lost (stopped and gone, or cleared from Settings) aren't counted as set.
  const live = new Set(AlarmKit.list().map((a) => a.id));
  const set = (sharedGet<KitRing[]>(SET_KEY) ?? []).filter((r) => live.has(r.id));
  const { cancel, add, keep } = reconcile(set, planned, Date.now());
  const now = Date.now();
  // A ring set by date days ago that's now the next one is set again by the wall clock.
  const toWall = (keep as KitRing[]).filter((r) => !r.wall && wallClockFor(r.at, now));
  const kept = keep.filter((r) => !toWall.includes(r));
  const goes = [...cancel, ...toWall.map((r) => r.id)];
  const adds: PlannedRing[] = [...add, ...toWall.map(({ id: _id, wall: _wall, ...r }) => r)];
  if (goes.length) AlarmKit.cancel(goes);
  const walls = adds.map((r) => wallClockFor(r.at, now));
  const ids = adds.length
    ? await AlarmKit.schedule(
        adds.map((r, i) => ({ ...r, title: ringTitle(r), ...(walls[i] ? { wallHour: walls[i].hour, wallMinute: walls[i].minute } : {}) })),
      )
    : [];
  const added: KitRing[] = adds.map((r, i) => ({ ...r, id: ids[i] ?? '', wall: walls[i] !== null })).filter((r) => r.id);
  sharedSet(SET_KEY, [...kept, ...added]);
}

async function applyNotifications(planned: PlannedRing[]) {
  const ours = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.identifier.startsWith(NOTE_PREFIX));
  await Promise.all(ours.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  // iOS keeps 64 pending notifications per app, shared with the rest of Locturne's: a week is plenty.
  const week = Date.now() + 7 * 24 * 60 * 60 * 1000;
  for (const r of planned.filter((p) => p.at > Date.now() && p.at <= week)) {
    await Notifications.scheduleNotificationAsync({
      identifier: `${NOTE_PREFIX}${r.kind}.${r.at}`,
      content: {
        title: ringTitle(r),
        body: 'Your apps are still asleep. Get up to wake them.',
        sound: r.sound,
        // Asks for time-sensitive; without the entitlement (tools/alarms/enable.mjs) iOS delivers it as active.
        interruptionLevel: 'timeSensitive',
        data: { kind: 'alarm', morningKey: r.morningKey },
      },
      // A calendar date with no time zone floats: 7:00 on that day wherever the phone is, as the
      // lock's morning does (audit 2026-11-30 #6). iOS months are 1-based.
      trigger: (() => {
        const d = new Date(r.at);
        return {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          year: d.getFullYear(),
          month: d.getMonth() + 1,
          day: d.getDate(),
          hour: d.getHours(),
          minute: d.getMinutes(),
          repeats: false,
        };
      })(),
    });
  }
}

/** The ring's title: Loc's voice, short. */
function ringTitle(r: PlannedRing): string {
  return r.kind === 'main' ? 'Morning. Your apps are asleep.' : 'Still in bed? So are your apps.';
}

// --- Out of bed -------------------------------------------------------------------------------

/** The app has seen you up this morning (30 steps, or a camera wake-up found you): the backups go. */
export function markOutOfBed(morningKey: string) {
  if (!ALARMS_READY || sharedGet<string>(OUT_OF_BED_KEY) === morningKey) return;
  sharedSet(OUT_OF_BED_KEY, morningKey);
  syncAlarms().catch(() => {});
}

/** This morning, if it's under way: a camera wake-up found you (a rep counted, the dance started). */
export function markOutOfBedNow() {
  if (!ALARMS_READY) return;
  const lock = readLock();
  if (lock.phase === 'morning') markOutOfBed(lock.morningKey);
}

/** During a morning with backups set: reads the steps since the ring, and marks you up at 30. */
export async function checkOutOfBed(now = new Date()): Promise<void> {
  if (!ALARMS_READY || !getAlarmPrefs().again) return;
  const lock = readLock(now);
  if (lock.phase !== 'morning' || sharedGet<string>(OUT_OF_BED_KEY) === lock.morningKey) return;
  const rang = ringTime(routineAt(now), lock.morningKey);
  if (now < rang) return;
  try {
    if (!(await Pedometer.isAvailableAsync())) return;
    const { steps } = await Pedometer.getStepCountAsync(rang, now);
    if (steps >= OUT_OF_BED_STEPS) markOutOfBed(lock.morningKey);
  } catch {
    // No motion access: the backups ring as planned, and any proof still cancels them.
  }
}

/** The live step watch below, while it runs. */
let outOfBedWatch: { remove(): void } | null = null;
let watchingKey: string | null = null;

function stopOutOfBedWatch() {
  outOfBedWatch?.remove();
  outOfBedWatch = null;
  watchingKey = null;
}

/**
 * While Locturne is open during a morning with backups still set: counts steps live, on any screen,
 * and marks you up at `OUT_OF_BED_STEPS` (history since the ring plus live), so the backups go
 * before you lock the phone (audit 2026-11-30 #4: Step away's timer, a long walk, a scan or photo
 * trip all rang the backups). Started on launch, every foreground and lock change; stopped in the
 * background, where `checkOutOfBed` on the next foreground takes over.
 */
async function watchOutOfBed(now = new Date()): Promise<void> {
  const prefs = getAlarmPrefs();
  const lock = readLock(now);
  const key = lock.morningKey;
  const wanted = prefs.on && prefs.again && lock.phase === 'morning' && sharedGet<string>(OUT_OF_BED_KEY) !== key;
  // Every lock sync calls this: a watch already running for this morning carries on.
  if (wanted && watchingKey === key) return;
  stopOutOfBedWatch();
  const rang = ringTime(routineAt(now), key);
  if (!wanted || now < rang) return;
  watchingKey = key;
  try {
    if (!(await Pedometer.isAvailableAsync())) return;
    const { steps: before } = await Pedometer.getStepCountAsync(rang, now);
    // Stopped (backgrounded, morning over) or replaced while the pedometer answered.
    if (watchingKey !== key || outOfBedWatch) return;
    if (before >= OUT_OF_BED_STEPS) {
      stopOutOfBedWatch();
      return markOutOfBed(key);
    }
    outOfBedWatch = Pedometer.watchStepCount(({ steps }) => {
      if (before + steps < OUT_OF_BED_STEPS) return;
      stopOutOfBedWatch();
      markOutOfBed(key);
    });
  } catch {
    // No motion access: the backups ring as planned, and any proof still cancels them.
  }
}

// --- "I'm up" ---------------------------------------------------------------------------------

/** True once when the ring's "I'm up" opened the app: the caller opens the wake screen. */
export function takeImUpRoute(): boolean {
  if (!ALARMS_READY) return false;
  return (AlarmKit.consumePendingRoute() ?? '').startsWith('wake:');
}

// --- Test ring ------------------------------------------------------------------------------

/**
 * One ring a minute from now, to hear it before trusting it (You → Developer, and later Rehearse a
 * night). Never remembered with the planned rings, so the next sync leaves it alone.
 */
export async function testRing(): Promise<AlarmSwitch> {
  if (!ALARMS_READY || !isIOS()) return 'off';
  const at = Date.now() + 60_000;
  const sound = alarmSound(getAlarmPrefs().sound).file;
  const ring = { kind: 'main' as const, at, morningKey: 'test', sound };
  if (alarmHome() === 'alarmkit') {
    if (!(await askAlarmKit())) return 'denied';
    await AlarmKit.schedule([{ ...ring, title: 'Test: your apps are asleep' }]);
  } else {
    if (!(await askNotifications())) return 'denied';
    await Notifications.scheduleNotificationAsync({
      identifier: `${NOTE_PREFIX}test.${at}`,
      content: { title: 'Test: your apps are asleep', body: 'This is how the alarm will sound.', sound, interruptionLevel: 'timeSensitive' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    });
  }
  return 'on';
}

// --- Night rehearsal ------------------------------------------------------------------------

/** The rehearsal's ring, kept apart from the planned ones so `syncAlarms` never touches it. */
const REHEARSAL_RING_KEY = 'alarm.rehearsalRing';
/** Not `lalarm.`: `applyNotifications` clears those on every sync. */
const REHEARSAL_NOTE_PREFIX = 'lalarm-rehearsal.';

/**
 * You → Rehearse a night: one ring at its morning start when the alarm is on (plan.ts
 * `rehearsalRingPlan`), cancelled once it's won or ended. The real lock never sees a rehearsal, so
 * the planned rings don't either; this is its own. Called on start, on every resume and on end
 * (features/dev/rehearsal), and with every alarm sync.
 */
export function syncRehearsalRing(now = new Date()): Promise<void> {
  if (!ALARMS_READY || !isIOS()) return Promise.resolve();
  const run = async () => {
    const set = sharedGet<{ id: string; at: number }>(REHEARSAL_RING_KEY) ?? null;
    const r = getRehearsal();
    const { cancel, scheduleAt } = rehearsalRingPlan({ now: now.getTime(), alarmOn: getAlarmPrefs().on, rehearsal: r, set });
    const kit = alarmHome() === 'alarmkit';
    if (cancel && set) {
      if (kit) AlarmKit.cancel([set.id]);
      else await Notifications.cancelScheduledNotificationAsync(set.id).catch(() => {});
      sharedRemove(REHEARSAL_RING_KEY);
    }
    if (scheduleAt === null) return;
    const sound = alarmSound(getAlarmPrefs().sound).file;
    const title = 'Rehearsal: your apps are asleep';
    if (kit) {
      if (AlarmKit.authorizationState() !== 'authorized') return;
      const [id] = await AlarmKit.schedule([{ kind: 'main', at: scheduleAt, morningKey: 'rehearsal', title, sound }]);
      if (id) sharedSet(REHEARSAL_RING_KEY, { id, at: scheduleAt });
    } else {
      if (!(await Notifications.getPermissionsAsync()).granted) return;
      const id = `${REHEARSAL_NOTE_PREFIX}${scheduleAt}`;
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title, body: 'Get up to wake them.', sound, interruptionLevel: 'timeSensitive' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(scheduleAt) },
      });
      sharedSet(REHEARSAL_RING_KEY, { id, at: scheduleAt });
    }
  };
  // In the same queue as the planned rings, so the two never interleave.
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

// --- Start ------------------------------------------------------------------------------------

/** At launch: keep the rings in step with the lock, and check for "up" on every foreground. */
export function startAlarms(): () => void {
  if (!ALARMS_READY || !isIOS()) return () => {};
  syncAlarms().catch(() => {});
  watchOutOfBed().catch(() => {});
  const stopLock = onLockChange(() => {
    syncAlarms().catch(() => {});
    // The morning may have just started, or been won (which ends the watch: no longer `morning`).
    watchOutOfBed().catch(() => {});
  });
  const sub = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return stopOutOfBedWatch();
    checkOutOfBed().catch(() => {});
    syncAlarms().catch(() => {});
    watchOutOfBed().catch(() => {});
  });
  return () => {
    stopLock();
    sub.remove();
    stopOutOfBedWatch();
  };
}
