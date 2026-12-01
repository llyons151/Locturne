import { requireOptionalNativeModule } from 'expo';

/**
 * AlarmKit, from JS (ios/LocturneAlarmKitModule.swift). On web, before iOS 26, in a build without
 * the module (it's kept out until the alarm is switched on: tools/alarms/enable.mjs), and in tests,
 * every call is a harmless no-op and `isSupported()` is false; src/lib/alarm then uses notifications.
 */
export type AlarmAuth = 'authorized' | 'denied' | 'notDetermined' | 'unsupported';

/** One ring: a fixed date (ms since 1970) for a morning, and the sound file in the app bundle. */
export type RingSpec = {
  kind: 'main' | 'backup';
  at: number;
  morningKey: string;
  title: string;
  sound?: string;
  /** Set by the wall clock instead of `at` (relative schedule): follows a time zone change. Both or neither. */
  wallHour?: number;
  wallMinute?: number;
};

type Native = {
  isSupported(): boolean;
  authorizationState(): AlarmAuth;
  requestAuthorization(): Promise<AlarmAuth>;
  schedule(specs: RingSpec[]): Promise<string[]>;
  cancel(ids: string[]): void;
  list(): { id: string; state: string }[];
  consumePendingRoute(): string | null;
};

const native = requireOptionalNativeModule<Native>('LocturneAlarmKit');

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export const AlarmKit = {
  isSupported: (): boolean => safe(() => native?.isSupported() ?? false, false),
  authorizationState: (): AlarmAuth => safe(() => native?.authorizationState() ?? 'unsupported', 'unsupported'),
  requestAuthorization: (): Promise<AlarmAuth> => native?.requestAuthorization().catch(() => 'denied' as const) ?? Promise.resolve('unsupported'),
  schedule: (specs: RingSpec[]): Promise<string[]> => native?.schedule(specs).catch(() => specs.map(() => '')) ?? Promise.resolve(specs.map(() => '')),
  cancel: (ids: string[]): void => safe(() => native?.cancel(ids), undefined),
  list: (): { id: string; state: string }[] => safe(() => native?.list() ?? [], []),
  consumePendingRoute: (): string | null => safe(() => native?.consumePendingRoute() ?? null, null),
};
