/** @type {import('@kingstinct/expo-apple-targets/build/config-plugin').ConfigFunction} */
// Locturne's widgets (user 2026-11-28): the Lock Screen line and the nightstand (StandBy) one.
// They read the lock's timeline the app writes to the App Group (src/lib/widget-state.ts).
module.exports = () => ({
  type: 'widget',
  name: 'LocturneWidget',
  bundleIdentifier: '.LocturneWidget',
  deploymentTarget: '17.4',
  entitlements: { 'com.apple.security.application-groups': ['group.com.lukelyons.locturne'] },
});
