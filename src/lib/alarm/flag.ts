/**
 * The alarm's one switch (user 2026-11-28: "I don't want them added yet, but once I do… seamless").
 * Off: nothing in src/lib/alarm schedules, asks or shows anything, and the Routine has no alarm row.
 *
 * To switch the alarm on, run `node tools/alarms/enable.mjs` (docs/ALARMS.md): it sets this to true and
 * does the native half (the module, the widget's alarm view, the Info.plist line, the sound).
 */
//
// Off for 1.0.4 (user 2026-11-30: no widget extension in this build). AlarmKit wants a widget extension
// for the alarm's Live Activity, or iOS may dismiss alarms, and that target was deleted (last in 6cb2860,
// targets/LocturneWidget). Switching back on: restore that folder from git, set up its App Store
// profile (`eas credentials -p ios`, production, set up all), then set this to true.
export const ALARMS_READY = false;
