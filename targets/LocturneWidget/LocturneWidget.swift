import SwiftUI
import WidgetKit

// The widget extension now only draws the alarm's Live Activity (LocturneAlarmActivity.swift):
// AlarmKit wants one, or "the system may unexpectedly dismiss alarms". The Lock Screen and
// StandBy widgets were removed 2026-11-30 (user: not needed now); they're in git history (c67a24a).

@main
struct LocturneWidgets: WidgetBundle {
  var body: some Widget {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) {
      LocturneAlarmActivity()
    }
    #endif
  }
}
