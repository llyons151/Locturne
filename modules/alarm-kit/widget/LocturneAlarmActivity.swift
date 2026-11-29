// Staged here, outside any target, until the alarm is switched on: tools/alarms/enable.mjs copies it
// into targets/LocturneWidget and adds it to the widget bundle. AlarmKit wants a widget extension that
// draws the alarm's Live Activity, or "the system may unexpectedly dismiss alarms" (Apple's sample).
// The alert itself is drawn by iOS; this is the Lock Screen and Dynamic Island while it's live.
#if canImport(AlarmKit)
import ActivityKit
import AlarmKit
import AppIntents
import SwiftUI
import WidgetKit

/// Must match LocturneAlarmData in modules/alarm-kit/ios/LocturneAlarmKitModule.swift field for field.
@available(iOS 26.0, *)
struct LocturneAlarmData: AlarmMetadata {
  var kind: String
  var morningKey: String
  init(kind: String, morningKey: String) { self.kind = kind; self.morningKey = morningKey }
  init() { self.kind = "main"; self.morningKey = "" }
}

/// The ring's Live Activity: a quiet line, the same voice as the Lock Screen pill.
@available(iOS 26.0, *)
struct LocturneAlarmActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AlarmAttributes<LocturneAlarmData>.self) { _ in
      HStack(spacing: 10) {
        Image(systemName: "moon.fill").font(.system(size: 18, weight: .semibold))
        VStack(alignment: .leading, spacing: 1) {
          Text("Your apps are still asleep").font(.system(size: 15, weight: .semibold))
          Text("Get up to wake them").font(.system(size: 13)).foregroundStyle(.secondary)
        }
        Spacer()
      }
      .padding()
    } dynamicIsland: { _ in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) { Image(systemName: "moon.fill") }
        DynamicIslandExpandedRegion(.center) { Text("Get up to wake them") }
      } compactLeading: {
        Image(systemName: "alarm.fill")
      } compactTrailing: {
        Image(systemName: "moon.fill")
      } minimal: {
        Image(systemName: "alarm.fill")
      }
    }
  }
}
#endif
