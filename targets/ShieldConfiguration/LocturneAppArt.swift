//
//  LocturneAppArt.swift
//  ShieldConfiguration
//
//  Block now's own screens for Instagram and TikTok (user, 2026-11-30): Loc sitting on a camera,
//  or holding TikTok's music out of reach. screen-time.ts puts `locturneAppArt` on the Block now
//  shield only: a picture file in the app group and a title for each app, keyed by bundle id.
//  Every other app keeps the shield's own picture and words.
//

import Foundation
import ManagedSettings

/// The config with that app's picture and title when it has its own, else as it was.
func locturneWithAppArt(_ config: [String: Any]?, application: Application) -> [String: Any]? {
  guard var config = config,
    let arts = config["locturneAppArt"] as? [String: [String: String]],
    let bundleId = application.bundleIdentifier,
    let art = arts[bundleId]
  else { return config }
  if let icon = art["icon"] { config["iconAppGroupRelativePath"] = icon }
  if let title = art["title"] {
    config["title"] = title
    config["titleNoApp"] = title
  }
  return config
}
