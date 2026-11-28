/**
 * Picks the store once, at startup (the root layout calls this before anything renders).
 *
 * RevenueCat runs in a development or release build on iOS with a real key in app.json
 * (`expo.extra.revenueCat.appleApiKey`, docs/REVENUECAT_SETUP.md). With the placeholder key,
 * in Expo Go or on the web, the dev stub runs instead: nothing is charged and the paywall
 * says so. A production EAS build refuses to start without a real key (app.config.js), and
 * any other release build on iOS without one (an Xcode archive, say) sells nothing and
 * unlocks nothing, except a preview build (`EXPO_PUBLIC_DEV_LABS`). Both keep what they must
 * remember in the App Group, so a paid user's lost night is re-armed at launch even with no
 * network (`useAppStart`).
 *
 * Free testing: with `EXPO_PUBLIC_FREE_TESTING=1` (eas.json's development and preview
 * profiles, and .env for `expo start`) the stub runs whatever the key: nothing is charged, the
 * paywall shows like a new user's, and its X takes you into the app subscribed (`skippable`,
 * user 2026-11-05). app.config.js refuses a production build with it set. To test sandbox
 * purchases on a phone, build the `purchases` profile: the preview build with free testing off.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';

import { createClosedPurchases, createDevPurchases, setPurchasesProvider } from './purchases';
import { createRevenueCatPurchases, ENTITLEMENT_KEY, revenueCatKey } from './revenuecat';
import { sharedGet, sharedSet } from './screen-time';

const appGroup = { get: sharedGet, set: sharedSet };

/**
 * The stub's subscription isn't RevenueCat's: drop an answer a real-store build left in the App
 * Group (a TestFlight build installed before this one). The extensions read its end date
 * (`locturnePaidUntil` in each extension's Locturne.swift), and a long-expired sandbox one would skip
 * every night the stub calls paid.
 */
function startStub(provider: Parameters<typeof setPurchasesProvider>[0]): void {
  sharedSet(ENTITLEMENT_KEY, null);
  setPurchasesProvider(provider);
}

export function startPurchases(): void {
  const extra = Constants.expoConfig?.extra as
    | { revenueCat?: { appleApiKey?: unknown; simulateAskToBuy?: unknown } }
    | undefined;
  const apiKey = revenueCatKey(extra?.revenueCat?.appleApiKey, { allowTestStore: __DEV__ });
  const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  // Build-profile checks do not run for every archive (for example, local Xcode
  // builds). A leftover free-testing flag must not bypass the real store in an
  // ordinary release; only development and explicitly enabled previews use it.
  if (process.env.EXPO_PUBLIC_FREE_TESTING === '1' && (__DEV__ || process.env.EXPO_PUBLIC_DEV_LABS === '1')) {
    startStub(createDevPurchases({ latencyMs: 400, store: appGroup, skippable: true }));
    return;
  }
  if (!apiKey && Platform.OS === 'ios' && !expoGo && !__DEV__ && process.env.EXPO_PUBLIC_DEV_LABS !== '1') {
    setPurchasesProvider(createClosedPurchases());
    return;
  }
  if (!apiKey || Platform.OS !== 'ios' || expoGo) {
    startStub(createDevPurchases({ latencyMs: 400, store: appGroup }));
    return;
  }
  if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG).catch(() => {});
  // Trusted Entitlements: a proxy rewriting RevenueCat's answers is caught (revenuecat.ts).
  Purchases.configure({
    apiKey,
    entitlementVerificationMode: Purchases.ENTITLEMENT_VERIFICATION_MODE.INFORMATIONAL,
  });
  // Apple Ads attribution: RevenueCat reads the AdServices token (no tracking prompt needed),
  // so trials and revenue show per Apple Ads keyword once the dashboard integration is on.
  Purchases.enableAdServicesAttributionTokenCollection().catch(() => {});
  // Sandbox only, dev builds only: every purchase comes back pending, like a teen's Ask to Buy.
  if (__DEV__ && extra?.revenueCat?.simulateAskToBuy === true) {
    Purchases.setSimulatesAskToBuyInSandbox(true).catch(() => {});
  }
  setPurchasesProvider(createRevenueCatPurchases(Purchases, { store: appGroup }));
}
