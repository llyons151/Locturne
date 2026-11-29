//
//  LocturneFeeds.swift
//  ShieldConfiguration
//
//  Feeds only's way in from the block screen (src/lib/feeds/entry.ts, docs/FEEDS_ONLY.md).
//  A daytime shield's config carries `locturneFeeds`: a second button's label for each real app
//  that has a Feeds site, keyed by bundle id. Over one of those apps the shield gets that button.
//  Its tap is handled by the ShieldAction extension (its own LocturneFeeds.swift).
//

import Foundation
import ManagedSettings

/// Which shielded apps are which site, for the ShieldAction extension: it only gets the app's
/// token, not its bundle id. Same key in both extensions.
let LOCTURNE_FEED_TOKENS_KEY = "locturne.feedTokens"

/// The token as a dictionary key: its JSON, base64. The same token always encodes the same way.
func locturneFeedTokenKey(_ token: ApplicationToken) -> String? {
  guard let data = try? JSONEncoder().encode(token) else { return nil }
  return data.base64EncodedString()
}

/// The config with the Feeds button added when `application` is one of the Feeds apps, else as it was.
func locturneWithFeedButton(_ config: [String: Any]?, application: Application) -> [String: Any]? {
  guard var config = config,
    let buttons = config["locturneFeeds"] as? [String: [String: String]],
    let bundleId = application.bundleIdentifier,
    let button = buttons[bundleId],
    let label = button["label"],
    let site = button["site"]
  else { return config }
  config["secondaryButtonLabel"] = label
  if let token = application.token {
    locturneRememberFeedToken(token, site: site)
  }
  return config
}

/// Writes down which site this app's token is. iOS may not let this extension write to the app
/// group; then the tap's notification just opens Feeds as it is (the `any` tap).
private func locturneRememberFeedToken(_ token: ApplicationToken, site: String) {
  guard let key = locturneFeedTokenKey(token), let defaults = userDefaults else { return }
  var known = defaults.dictionary(forKey: LOCTURNE_FEED_TOKENS_KEY) as? [String: String] ?? [:]
  if known[key] == site { return }
  // Only a handful of apps ever land here; a reinstall makes a new token, so drop the oldest pile.
  if known.count >= 16 { known = [:] }
  known[key] = site
  defaults.set(known, forKey: LOCTURNE_FEED_TOKENS_KEY)
}
