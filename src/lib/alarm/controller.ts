import * as Notifications from 'expo-notifications';
import { Pedometer } from 'expo-sensors';
import { AppState, Platform } from 'react-native';

import { AlarmKit, type AlarmAuth } from '../../../modules/alarm-kit';
import { onLockChange, pastLastPaid, readLock, routineAt } from '../lock-controller';
import { isStoodDown, sharedGet, sharedSet } from '../screen-time';
import { ALARMS_READY } from './flag';
import { DEFAULT_ALARM_PREFS, OUT_OF_BED_STEPS, planRings, reconcile, ringTime, type AlarmPrefs, type PlannedRing, type SetRing } from './plan';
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
  await syncAlarms();
  return on ? 'on' : 'off';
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
  return planRings({
    now,
    prefs: getAlarmPrefs(),
    routine: routineAt(now),
    // This morning, once it's won or freed; any morning past the last paid one.
    done: (key) => (key === lock.morningKey && (lock.phase === 'day' || lock.phase === 'off')) || pastLastPaid(key),
    outOfBed: (key) => key === outOfBed,
    standingDown: isStoodDown(),
  });
}

let queue: Promise<void> = Promise.resolve();

/** Sets, keeps and cancels rings until what's set matches the plan. Queued, so two never overlap. */
export function syncAlarms(now = new Date()): Promise<void> {
  if (!ALARMS_READY || !isIOS()) return Promise.resolve();
  const run = async () => {
    const planned = plannedRings(now);
    if (alarmHome() === 'alarmkit') await applyAlarmKit(planned);
    else await applyNotifications(planned);
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

async function applyAlarmKit(planned: PlannedRing[]) {
  // Rings iOS already lost (stopped and gone, or cleared from Settings) aren't counted as set.
  const live = new Set(AlarmKit.list().map((a) => a.id));
  const set = (sharedGet<SetRing[]>(SET_KEY) ?? []).filter((r) => live.has(r.id));
  const { cancel, add, keep } = reconcile(set, planned);
  if (cancel.length) AlarmKit.cancel(cancel);
  const ids = add.length
    ? await AlarmKit.schedule(add.map((r) => ({ ...r, title: ringTitle(r) })))
    : [];
  const added = add.map((r, i) => ({ ...r, id: ids[i] ?? '' })).filter((r) => r.id);
  sharedSet(SET_KEY, [...keep, ...added]);
}

async function applyNotifications(planned: PlannedRing[]) {
  const ours = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.identifier.startsWith(NOTE_PREFIX));
  await Promise.all(ours.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  // iOS keeps 64 pending notifications per app, shared with the rest of Locturne's: a week is plenty.
  const week = Date.now() + 7 * 24 * 60 * 60 * 1000;
  for (const r of planned.filter((p) => p.at <= week)) {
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
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.at) },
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

// --- Start ------------------------------------------------------------------------------------

/** At launch: keep the rings in step with the lock, and check for "up" on every foreground. */
export function startAlarms(): () => void {
  if (!ALARMS_READY || !isIOS()) return () => {};
  syncAlarms().catch(() => {});
  const stopLock = onLockChange(() => {
    syncAlarms().catch(() => {});
  });
  const sub = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    checkOutOfBed().catch(() => {});
    syncAlarms().catch(() => {});
  });
  return () => {
    stopLock();
    sub.remove();
  };
}
