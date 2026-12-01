/** @type {import('@kingstinct/expo-apple-targets/build/config-plugin').ConfigFunction} */
// Holds only the alarm's Live Activity (AlarmKit needs one). The Lock Screen and StandBy widgets
// were removed 2026-11-30; same target and bundle id, so the signing profiles still match.
module.exports = () => ({
  type: 'widget',
  name: 'LocturneWidget',
  bundleIdentifier: '.LocturneWidget',
  deploymentTarget: '17.4',
  entitlements: { 'com.apple.security.application-groups': ['group.com.lukelyons.locturne'] },
});
