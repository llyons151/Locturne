//
//  ShieldConfigurationExtension.swift
//  ShieldConfiguration
//
//  Created by Robert Herber on 2024-10-25.
//

import Foundation
import ManagedSettings
import ManagedSettingsUI
import UIKit
import os

func convertBase64StringToImage(imageBase64String: String?) -> UIImage? {
  if let imageBase64String = imageBase64String {
    let imageData = Data(base64Encoded: imageBase64String)
    let image = UIImage(data: imageData!)
    return image
  }

  return nil
}

func buildLabel(text: String?, with color: UIColor?, placeholders: [String: String?])
  -> ShieldConfiguration.Label? {
  if let text = text {
    let color = color ?? UIColor.label
    return .init(text: replacePlaceholders(text, with: placeholders), color: color)
  }

  return nil
}

func loadImageFromAppGroupDirectory(relativeFilePath: String) -> UIImage? {
  let appGroupDirectory = getAppGroupDirectory()

  let fileURL = appGroupDirectory!.appendingPathComponent(relativeFilePath)

  // Load the image data
  guard let imageData = try? Data(contentsOf: fileURL) else {
    print("Error: Could not load data from \(fileURL.path)")
    return nil
  }

  // Create and return the UIImage
  return UIImage(data: imageData)
}

func resolveIcon(dict: [String: Any]) -> UIImage? {
  let iconAppGroupRelativePath = dict["iconAppGroupRelativePath"] as? String
  let iconSystemName = dict["iconSystemName"] as? String

  var image: UIImage?

  if let iconSystemName = iconSystemName {
    image = UIImage(systemName: iconSystemName)
    // The tint is for the symbol only: a picture (Locturne's moon icon) keeps its colours.
    if let iconTint = getColor(color: dict["iconTint"] as? [String: Double]) {
      image = image?.withTintColor(iconTint, renderingMode: .alwaysOriginal)
    }
  }

  // A picture from the app group wins, but only if it loads: a missing file keeps the symbol.
  if let iconAppGroupRelativePath = iconAppGroupRelativePath,
    let picture = loadImageFromAppGroupDirectory(relativeFilePath: iconAppGroupRelativePath) {
    image = picture
  }

  return image
}

func buildShield(placeholders: [String: String?], config: [String: Any]?)
  -> ShieldConfiguration {

  if let appGroup = appGroup {
    logger.log("Calling getShieldConfiguration with appgroup: \(appGroup, privacy: .public)")
  } else {
    logger.log("Calling getShieldConfiguration without appgroup!")
  }

  CFPreferencesAppSynchronize(kCFPreferencesCurrentApplication)

  if let config = config {
    // Developer test (2026-11-30): Home's sky as the background. A shield takes only a colour, so the
    // picture becomes one (`UIColor(patternImage:)`), tiled from the top left at one pixel a point
    // (features/moons/shield-sky.tsx). Unproven: iOS may drop it. A missing file keeps the plain colour.
    let backgroundColor = (config["locturneBackgroundImage"] as? String)
      .flatMap { loadImageFromAppGroupDirectory(relativeFilePath: $0) }
      .map { UIColor(patternImage: $0) }
      ?? getColor(color: config["backgroundColor"] as? [String: Double])

    // "Shh. {applicationOrDomainDisplayName} is asleep.": iOS can leave the name out, and the
    // placeholder would then show as written, so those shields fall back to `titleNoApp`.
    let named = (placeholders["applicationOrDomainDisplayName"] ?? nil).map { !$0.isEmpty } ?? false
    let title = named ? config["title"] as? String : (config["titleNoApp"] as? String ?? config["title"] as? String)
    let titleColor = getColor(color: config["titleColor"] as? [String: Double])

    // The moon ring: time left ahead of the subtitle, and the ring drawn around the icon
    // (LocturneShieldRing.swift), only while the block is under way.
    let ring = locturneRingProgress(config: config)
    let subtitle = (config["subtitle"] as? String).map { words in
      ring.map { "\(locturneTimeLeftLine(minutes: $0.left)) \(words)" } ?? words
    }
    let subtitleColor = getColor(color: config["subtitleColor"] as? [String: Double])

    let primaryButtonLabel = config["primaryButtonLabel"] as? String
    let primaryButtonLabelColor = getColor(
      color: config["primaryButtonLabelColor"] as? [String: Double])
    let primaryButtonBackgroundColor = getColor(
      color: config["primaryButtonBackgroundColor"] as? [String: Double])

    let secondaryButtonLabel = config["secondaryButtonLabel"] as? String
    let secondaryButtonLabelColor = getColor(
      color: config["secondaryButtonLabelColor"] as? [String: Double]
    )

    let shield = ShieldConfiguration(
      backgroundBlurStyle: config["backgroundBlurStyle"] != nil
        ? (config["backgroundBlurStyle"] as? Int).flatMap(UIBlurEffect.Style.init) : nil,
      backgroundColor: backgroundColor,
      icon: locturneShieldIcon(config: config, ring: ring, picture: resolveIcon(dict: config)),
      title: buildLabel(text: title, with: titleColor, placeholders: placeholders),
      subtitle: buildLabel(text: subtitle, with: subtitleColor, placeholders: placeholders),
      primaryButtonLabel: buildLabel(
        text: primaryButtonLabel, with: primaryButtonLabelColor, placeholders: placeholders),
      primaryButtonBackgroundColor: primaryButtonBackgroundColor,
      secondaryButtonLabel: buildLabel(
        text: secondaryButtonLabel, with: secondaryButtonLabelColor, placeholders: placeholders)
    )
    logger.log("shield initialized")

    return shield
  }

  return ShieldConfiguration()
}

// Override the functions below to customize the shields used in various situations.
// The system provides a default appearance for any methods that your subclass doesn't override.
// Make sure that your class name matches the NSExtensionPrincipalClass in your Info.plist.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  override func configuration(shielding application: Application) -> ShieldConfiguration {
    // Customize the shield as needed for applications.

    // Locturne: Instagram and YouTube get "Open without Reels/Shorts" on a daytime shield (LocturneFeeds.swift),
    // and Block now gives Instagram and TikTok their own picture and title (LocturneAppArt.swift).
    let config = locturneWithAppArt(
      locturneWithFeedButton(
        getActivitySelectionPrefixedConfigFromUserDefaults(
          keyPrefix: SHIELD_CONFIGURATION_FOR_SELECTION_PREFIX,
          fallbackKey: FALLBACK_SHIELD_CONFIGURATION_KEY,
          applicationToken: application.token
        ),
        application: application
      ),
      application: application
    )

    let placeholders: [String: String?] = [
      "applicationOrDomainDisplayName": application.localizedDisplayName,
      "token": application.token.map { "\($0.hashValue)" } ?? "",
      "tokenType": "application",
      "familyActivitySelectionId": getPossibleFamilyActivitySelectionIds(
        applicationToken: application.token
      ).first?.id
    ]

    return buildShield(
      placeholders: placeholders,
      config: config
    )
  }

  override func configuration(shielding application: Application, in category: ActivityCategory)
    -> ShieldConfiguration {

    logger.log("shielding application category")

    let config = locturneWithAppArt(
      locturneWithFeedButton(
        getActivitySelectionPrefixedConfigFromUserDefaults(
          keyPrefix: SHIELD_CONFIGURATION_FOR_SELECTION_PREFIX,
          fallbackKey: FALLBACK_SHIELD_CONFIGURATION_KEY,
          applicationToken: application.token,
          categoryToken: category.token
        ),
        application: application
      ),
      application: application
    )

    let placeholders = [
      "applicationOrDomainDisplayName": application.localizedDisplayName,
      "token": category.token.map { "\($0.hashValue)" } ?? "",
      "tokenType": "application_category",
      "familyActivitySelectionId": getPossibleFamilyActivitySelectionIds(
        applicationToken: application.token,
        categoryToken: category.token
      ).first?.id
    ]

    return buildShield(
      placeholders: placeholders,
      config: config
    )
  }

  override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
    logger.log("shielding web domain")

    let config = getActivitySelectionPrefixedConfigFromUserDefaults(
      keyPrefix: SHIELD_CONFIGURATION_FOR_SELECTION_PREFIX,
      fallbackKey: FALLBACK_SHIELD_CONFIGURATION_KEY,
      webDomainToken: webDomain.token
    )

    let placeholders = [
      "applicationOrDomainDisplayName": webDomain.domain,
      "token": webDomain.token.map { "\($0.hashValue)" } ?? "",
      "tokenType": "web_domain",
      "familyActivitySelectionId": getPossibleFamilyActivitySelectionIds(
        webDomainToken: webDomain.token
      ).first?.id
    ]

    return buildShield(
      placeholders: placeholders,
      config: config
    )
  }

  override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory)
    -> ShieldConfiguration {

    logger.log("shielding web domain category")

    let config = getActivitySelectionPrefixedConfigFromUserDefaults(
      keyPrefix: SHIELD_CONFIGURATION_FOR_SELECTION_PREFIX,
      fallbackKey: FALLBACK_SHIELD_CONFIGURATION_KEY,
      webDomainToken: webDomain.token,
      categoryToken: category.token
    )

    let placeholders = [
      "applicationOrDomainDisplayName": webDomain.domain,
      "token": category.token.map { "\($0.hashValue)" } ?? "",
      "tokenType": "web_domain_category",
      "familyActivitySelectionId": getPossibleFamilyActivitySelectionIds(
        webDomainToken: webDomain.token,
        categoryToken: category.token
      ).first?.id
    ]

    return buildShield(
      placeholders: placeholders,
      config: config
    )
  }
}
