/**
 * The alarm's one switch (user 2026-11-28: "I don't want them added yet, but once I do… seamless").
 * Off: nothing in src/lib/alarm schedules, asks or shows anything, and the Routine has no alarm row.
 *
 * To switch the alarm on, run `node tools/alarms/enable.mjs` (docs/ALARMS.md): it sets this to true and
 * does the native half (the module, the widget's alarm view, the Info.plist line, the sound).
 */
export const ALARMS_READY = true;
