//
//  LocturneFeeds.swift
//  ShieldAction
//
//  The daytime shield's second button over Instagram or YouTube (src/lib/feeds/entry.ts): a shield
//  button can't open an app, so it sends that site's notification, and tapping it opens the site in
//  Locturne's Feeds. The ShieldConfiguration extension wrote down which site each app's token is
//  (its LocturneFeeds.swift); an app it couldn't place gets the `any` notification.
//

import Foundation
import ManagedSettings

/// The action type the app writes for that button (`OPEN_FEED` in src/lib/screen-time.ts).
let LOCTURNE_OPEN_FEED = "locturneOpenFeed"

/// Same key and encoding as the ShieldConfiguration extension's.
private let LOCTURNE_FEED_TOKENS_KEY = "locturne.feedTokens"

private func locturneFeedSite(_ token: ApplicationToken) -> String? {
  guard let data = try? JSONEncoder().encode(token) else { return nil }
  let known = userDefaults?.dictionary(forKey: LOCTURNE_FEED_TOKENS_KEY) as? [String: String]
  return known?[data.base64EncodedString()]
}

func locturneOpenFeed(config: [String: Any], applicationToken: ApplicationToken?) {
  let taps = config["feedTaps"] as? [String: [String: Any]] ?? [:]
  let site = applicationToken.flatMap(locturneFeedSite)
  guard let payload = site.flatMap({ taps[$0] }) ?? taps["any"] else { return }
  sendNotification(contents: payload, placeholders: [:])
}
