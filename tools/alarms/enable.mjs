// Switches the morning alarm on (src/lib/alarm, docs/ALARMS.md). Run once, then make a build:
//   node tools/alarms/enable.mjs
// Safe to run twice: every step checks first. To undo, revert these files in git.
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const at = (p) => join(root, p);
const done = [];

// 1. The JS switch.
const flag = at('src/lib/alarm/flag.ts');
const flagSrc = readFileSync(flag, 'utf8');
if (flagSrc.includes('ALARMS_READY = false')) {
  writeFileSync(flag, flagSrc.replace('ALARMS_READY = false', 'ALARMS_READY = true'));
  done.push('ALARMS_READY = true (src/lib/alarm/flag.ts)');
}

// 2. The native module back into autolinking.
const pkgPath = at('package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const exclude = pkg.expo?.autolinking?.exclude;
if (exclude?.includes('alarm-kit')) {
  pkg.expo.autolinking.exclude = exclude.filter((m) => m !== 'alarm-kit');
  if (!pkg.expo.autolinking.exclude.length) delete pkg.expo.autolinking.exclude;
  if (!Object.keys(pkg.expo.autolinking).length) delete pkg.expo.autolinking;
  if (!Object.keys(pkg.expo).length) delete pkg.expo;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  done.push('modules/alarm-kit autolinked (package.json)');
}

// 3. The alarm's Live Activity into the widget extension (AlarmKit wants one, or alarms can be dismissed).
const activityTo = at('targets/LocturneWidget/LocturneAlarmActivity.swift');
if (!existsSync(activityTo)) {
  copyFileSync(at('modules/alarm-kit/widget/LocturneAlarmActivity.swift'), activityTo);
  done.push('LocturneAlarmActivity.swift copied into targets/LocturneWidget');
}
const bundlePath = at('targets/LocturneWidget/LocturneWidget.swift');
const bundle = readFileSync(bundlePath, 'utf8');
const marker = "    // ALARM-ACTIVITY (tools/alarms/enable.mjs puts the alarm's Live Activity here)";
if (bundle.includes(marker)) {
  writeFileSync(
    bundlePath,
    bundle.replace(
      marker,
      '    #if canImport(AlarmKit)\n    if #available(iOS 26.0, *) {\n      LocturneAlarmActivity()\n    }\n    #endif',
    ),
  );
  done.push('LocturneAlarmActivity added to the widget bundle');
}

// 4. app.json: the AlarmKit purpose string and the ring sounds in the bundle.
const appPath = at('app.json');
const appBefore = readFileSync(appPath, 'utf8');
const app = JSON.parse(appBefore);
const ios = app.expo.ios;
ios.infoPlist ??= {};
if (!ios.infoPlist.NSAlarmKitUsageDescription) {
  ios.infoPlist.NSAlarmKitUsageDescription = 'Locturne rings at your morning start, so you can get up and wake your apps.';
  done.push('NSAlarmKitUsageDescription (app.json)');
}
// No time-sensitive entitlement: the App ID doesn't have that capability, and a build signed with an
// entitlement its profile lacks fails (as push did: plugins/with-local-notifications-only.js). Without
// it, the older-iPhone ring is an ordinary notification with Loc's sound; AlarmKit (iOS 26+) needs none.
const plugins = app.expo.plugins;
const i = plugins.findIndex((p) => p === 'expo-notifications' || (Array.isArray(p) && p[0] === 'expo-notifications'));
// Every ring sound (tools/sounds/alarms.py, src/lib/alarm/sounds.ts): the plugin copies them into the
// app bundle, where both AlarmKit's `.named` and the notification's `sound` find them.
const ringSounds = readdirSync(at('assets/sounds'))
  .filter((f) => /^locturne-alarm.*\.caf$/.test(f))
  .sort()
  .map((f) => `./assets/sounds/${f}`);
const current = i >= 0 && Array.isArray(plugins[i]) ? plugins[i][1] : {};
const missing = ringSounds.filter((s) => !(current.sounds ?? []).includes(s));
if (i >= 0 && missing.length) {
  plugins[i] = ['expo-notifications', { ...current, sounds: [...(current.sounds ?? []), ...missing] }];
  done.push(`${missing.length} alarm sound(s) bundled (expo-notifications sounds)`);
}
// Only when something changed: rewriting reformats the file's hand-kept lines.
if (JSON.stringify(JSON.parse(appBefore)) !== JSON.stringify(app)) writeFileSync(appPath, JSON.stringify(app, null, 2) + '\n');

console.log(done.length ? `Alarm switched on:\n- ${done.join('\n- ')}` : 'Already on: nothing to change.');
console.log('\nNext: make a build, then You → Developer → "Test the alarm in a minute" on a locked phone.');
