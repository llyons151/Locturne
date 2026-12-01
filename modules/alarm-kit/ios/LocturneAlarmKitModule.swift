import ExpoModulesCore
import Foundation
import SwiftUI
import AppIntents
#if canImport(AlarmKit)
import AlarmKit
import ActivityKit
#endif

/*
 Locturne's bridge to AlarmKit (iOS 26+): the morning alarm, rung at the morning start, and the two
 optional backups (docs/reports/Alarm and wake methods.md). Ported from Repwake's (2026-11-10).

 The alarm has no mission of its own. Stop always works (iOS never lets an app block it: Apple DTS,
 forums 852856): the apps stay asleep, which is the lock's job, not the ring's. The second button is
 "I'm up", which opens the morning's wake-up. The JS side (src/lib/alarm) plans the rings from the
 routine, sets and cancels them here, and routes "I'm up" to the wake screen.

 That button's intent is reported not to run on some devices (forums 855611), so the JS side also
 checks for a live morning on every foreground. No entitlement is needed (forums 797950); the app
 needs NSAlarmKitUsageDescription in Info.plist (tools/alarms/enable.mjs adds it).
 */

let locturnePendingRouteKey = "locturne.alarm.pendingRoute"
let locturnePendingRouteAtKey = "locturne.alarm.pendingRouteAt"

#if canImport(AlarmKit)
/// What each ring is for. The widget extension declares the same type, field for field
/// (modules/alarm-kit/widget/LocturneAlarmActivity.swift, copied into targets/LocturneWidget when enabled).
@available(iOS 26.0, *)
public struct LocturneAlarmData: AlarmMetadata {
  public var kind: String
  public var morningKey: String
  public init(kind: String, morningKey: String) { self.kind = kind; self.morningKey = morningKey }
  public init() { self.kind = "main"; self.morningKey = "" }
}

/// The alarm's "I'm up" button: opens the app on the morning's wake-up.
@available(iOS 26.0, *)
public struct LocturneImUpIntent: LiveActivityIntent {
  public static let title: LocalizedStringResource = "I'm up"
  public static let description = IntentDescription("Opens Locturne on this morning's wake-up.")
  public static let openAppWhenRun: Bool = true

  @Parameter(title: "Alarm ID")
  public var alarmID: String

  public init(alarmID: String) { self.alarmID = alarmID }
  public init() { self.alarmID = "" }

  public func perform() async throws -> some IntentResult {
    UserDefaults.standard.set("wake:\(alarmID)", forKey: locturnePendingRouteKey)
    UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: locturnePendingRouteAtKey)
    return .result()
  }
}
#endif

/// One ring: a fixed date (ms since 1970) for a morning.
struct LocturneRingSpec: Record {
  @Field var kind: String = "main"
  @Field var at: Double = 0
  @Field var morningKey: String = ""
  @Field var title: String = "Morning"
  @Field var sound: String? = nil
  /// Set: rung by the wall clock (the next time it shows this), so it follows a time zone change.
  @Field var wallHour: Int? = nil
  @Field var wallMinute: Int? = nil
}

public class LocturneAlarmKitModule: Module {
  private var updates: Task<Void, Never>? = nil

  public func definition() -> ModuleDefinition {
    Name("LocturneAlarmKit")

    Events("onAlarmsChanged")

    Function("isSupported") { () -> Bool in
      if #available(iOS 26.0, *) { return true }
      return false
    }

    Function("authorizationState") { () -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return Self.describe(AlarmManager.shared.authorizationState) }
      #endif
      return "unsupported"
    }

    AsyncFunction("requestAuthorization") { () async -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        do {
          return Self.describe(try await AlarmManager.shared.requestAuthorization())
        } catch {
          return "denied"
        }
      }
      #endif
      return "unsupported"
    }

    /// Sets each ring as its own alarm and returns their ids, in order. A ring iOS refuses gets "".
    AsyncFunction("schedule") { (specs: [LocturneRingSpec]) async -> [String] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        var ids: [String] = []
        for spec in specs {
          let id = UUID()
          do {
            try await AlarmManager.shared.schedule(id: id, configuration: Self.configuration(spec, id: id))
            ids.append(id.uuidString)
          } catch {
            ids.append("")
          }
        }
        return ids
      }
      #endif
      return specs.map { _ in "" }
    }

    /// Removes rings, sounding or not. Unknown ids are ignored.
    Function("cancel") { (ids: [String]) in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        for raw in ids {
          guard let id = UUID(uuidString: raw) else { continue }
          try? AlarmManager.shared.stop(id: id)
          try? AlarmManager.shared.cancel(id: id)
        }
      }
      #endif
    }

    /// Every alarm this app has with AlarmKit, and its state.
    Function("list") { () -> [[String: Any]] in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let alarms = (try? AlarmManager.shared.alarms) ?? []
        return alarms.map(Self.describe)
      }
      #endif
      return []
    }

    /// The route "I'm up" left, once, if it's under ten minutes old.
    Function("consumePendingRoute") { () -> String? in
      let defaults = UserDefaults.standard
      let route = defaults.string(forKey: locturnePendingRouteKey)
      let at = defaults.double(forKey: locturnePendingRouteAtKey)
      defaults.removeObject(forKey: locturnePendingRouteKey)
      defaults.removeObject(forKey: locturnePendingRouteAtKey)
      guard let route, Date().timeIntervalSince1970 * 1000 - at < 10 * 60 * 1000 else { return nil }
      return route
    }

    OnStartObserving {
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        self.updates?.cancel()
        self.updates = Task { [weak self] in
          for await alarms in AlarmManager.shared.alarmUpdates {
            self?.sendEvent("onAlarmsChanged", ["alarms": alarms.map(Self.describe)])
          }
        }
      }
      #endif
    }

    OnStopObserving {
      self.updates?.cancel()
      self.updates = nil
    }
  }

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private static func describe(_ state: AlarmManager.AuthorizationState) -> String {
    switch state {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .notDetermined: return "notDetermined"
    @unknown default: return "notDetermined"
    }
  }

  @available(iOS 26.0, *)
  private static func describe(_ alarm: Alarm) -> [String: Any] {
    let state: String
    switch alarm.state {
    case .scheduled: state = "scheduled"
    case .countdown: state = "countdown"
    case .paused: state = "paused"
    case .alerting: state = "alerting"
    @unknown default: state = "unknown"
    }
    return ["id": alarm.id.uuidString, "state": state]
  }

  @available(iOS 26.0, *)
  private static func configuration(_ spec: LocturneRingSpec, id: UUID) -> AlarmManager.AlarmConfiguration<LocturneAlarmData> {
    let alert = AlarmPresentation.Alert(
      title: LocalizedStringResource(stringLiteral: spec.title),
      stopButton: AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.fill"),
      secondaryButton: AlarmButton(text: "I'm up", textColor: .black, systemImageName: "figure.walk"),
      secondaryButtonBehavior: .custom
    )
    let attributes = AlarmAttributes<LocturneAlarmData>(
      presentation: AlarmPresentation(alert: alert),
      metadata: LocturneAlarmData(kind: spec.kind, morningKey: spec.morningKey),
      // Moon white, as the app's buttons. Never a glow.
      tintColor: Color(red: 0.93, green: 0.96, blue: 0.98)
    )
    let sound: AlertConfiguration.AlertSound = spec.sound.map { .named($0) } ?? .default
    // The next morning's rings go by the wall clock (alarm/plan.ts `wallClockFor`): a flight west
    // overnight still rings at 7:00 local. The rest are fixed dates, re-planned when the app opens.
    let schedule: Alarm.Schedule
    if let hour = spec.wallHour, let minute = spec.wallMinute {
      schedule = .relative(Alarm.Schedule.Relative(time: Alarm.Schedule.Relative.Time(hour: hour, minute: minute), repeats: .never))
    } else {
      schedule = .fixed(Date(timeIntervalSince1970: spec.at / 1000))
    }
    return AlarmManager.AlarmConfiguration(
      countdownDuration: nil,
      schedule: schedule,
      attributes: attributes,
      secondaryIntent: LocturneImUpIntent(alarmID: id.uuidString),
      sound: sound
    )
  }
  #endif
}
