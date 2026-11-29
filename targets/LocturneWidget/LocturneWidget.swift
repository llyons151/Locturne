import SwiftUI
import WidgetKit

// Locturne's widgets (user 2026-11-28). The app writes the lock's next few days to the App Group as
// a timeline (`locturne.widget`, src/lib/widget-state.ts); each stretch here is one timeline entry,
// so the widget steps from evening to night to morning on its own with the app closed. Times count
// down with `Text(timerInterval:)`, which needs no reloads. Never a glow; the silhouette Loc stays a
// template image, so iOS 26's tinted and clear styles colour him like any other text.

let widgetAppGroup = "group.com.lukelyons.locturne"
let widgetKey = "locturne.widget"

enum LockPhase: String { case night, morning, day, off }

struct LockEntry: TimelineEntry {
  let date: Date
  let phase: LockPhase
  /// When this stretch ends: morning start at night, bedtime in the day.
  let until: Date
  /// What wakes the apps, short: "walk 200".
  let wake: String
  let mornings: Int
  /// Nothing written yet (before the first open after the widget was added).
  var empty = false
  /// Now to the stretch's end, never backwards (a `ClosedRange` with its ends crossed traps).
  var left: ClosedRange<Date> { date...max(date, until) }
}

/// The timeline the app wrote, as entries; one placeholder when there's none yet.
func readEntries(now: Date = Date()) -> [LockEntry] {
  guard
    let state = UserDefaults(suiteName: widgetAppGroup)?.dictionary(forKey: widgetKey),
    let raw = state["entries"] as? [[String: Any]]
  else {
    return [LockEntry(date: now, phase: .off, until: now, wake: "walk 200", mornings: 0, empty: true)]
  }
  let mornings = (state["mornings"] as? NSNumber)?.intValue ?? 0
  let entries = raw.compactMap { e -> LockEntry? in
    guard let at = (e["at"] as? NSNumber)?.doubleValue, let until = (e["until"] as? NSNumber)?.doubleValue else { return nil }
    let phase = LockPhase(rawValue: e["phase"] as? String ?? "") ?? .off
    return LockEntry(date: Date(timeIntervalSince1970: at), phase: phase, until: Date(timeIntervalSince1970: until), wake: e["wake"] as? String ?? "", mornings: mornings)
  }
  // From the stretch under way now on: its start is moved to now, so it shows at once.
  let current = entries.filter { $0.until > now }
  guard let first = current.first else {
    return [LockEntry(date: now, phase: .off, until: now, wake: "", mornings: mornings, empty: true)]
  }
  var out = current
  out[0] = LockEntry(date: min(first.date, now), phase: first.phase, until: first.until, wake: first.wake, mornings: mornings)
  return out
}

struct LockProvider: TimelineProvider {
  func placeholder(in context: Context) -> LockEntry {
    LockEntry(date: Date(), phase: .night, until: Date().addingTimeInterval(6 * 3600), wake: "walk 200", mornings: 12)
  }
  func getSnapshot(in context: Context, completion: @escaping (LockEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : readEntries()[0])
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<LockEntry>) -> Void) {
    let entries = readEntries()
    // Past the last stretch, ask again; the app writes a fresh timeline whenever the lock changes.
    let after = entries.last?.until ?? Date().addingTimeInterval(3600)
    completion(Timeline(entries: entries, policy: .after(after)))
  }
}

// MARK: - Words

func clock(_ date: Date) -> String {
  let f = DateFormatter()
  f.dateFormat = "h:mm"
  return f.string(from: date)
}

func clockWithUnit(_ date: Date) -> String {
  let f = DateFormatter()
  f.dateFormat = "h:mm a"
  return f.string(from: date).lowercased()
}

extension LockEntry {
  /// The headline: what the apps are doing.
  var title: String {
    switch phase {
    case .night: return "Apps asleep"
    case .morning: return "They're waiting"
    case .day, .off: return "Apps awake"
    }
  }
  /// The line under it.
  var detail: String {
    switch phase {
    case .night: return "\(wake) to wake them"
    case .morning: return "\(wake.prefix(1).uppercased() + wake.dropFirst()) to wake them"
    case .day: return "Bedtime \(clockWithUnit(until))"
    case .off: return empty ? "Open Locturne once" : "No bedtime tonight"
    }
  }
}

extension LockEntry {
  /// The pill's words: short enough for one line beside the clock.
  var pillText: String {
    switch phase {
    case .night: return "Asleep till \(clock(until))"
    case .morning: return "\(wake.prefix(1).uppercased() + wake.dropFirst()) to wake"
    case .day: return "Bed at \(clock(until))"
    case .off: return empty ? "Open Locturne" : "No bedtime tonight"
    }
  }
  var pillIcon: String {
    switch phase {
    case .night: return "moon.fill"
    case .morning: return "figure.walk"
    default: return "moon"
    }
  }
}

// MARK: - Loc

/// Loc peeking over the widget's edge (the app's silhouette), eyes shut while the apps sleep.
struct LocPeek: View {
  let awake: Bool
  var body: some View {
    Image("LocPeek")
      .resizable()
      .renderingMode(.template)
      .aspectRatio(818.0 / 552.0, contentMode: .fit)
      .overlay {
        GeometryReader { g in
          let w = g.size.width, h = g.size.height
          // Where his eyes sit in the drawing, as shares of its box.
          ForEach([0.428, 0.56], id: \.self) { x in
            Group {
              if awake {
                Ellipse().fill(.background).frame(width: w * 0.036, height: h * 0.034)
              } else {
                Capsule().fill(.background).frame(width: w * 0.04, height: max(1, h * 0.008))
              }
            }
            .position(x: w * x, y: h * 0.675)
          }
        }
      }
      .accessibilityLabel(awake ? "Loc, awake" : "Loc, asleep")
  }
}

// MARK: - Lock Screen

struct LockScreenView: View {
  @Environment(\.widgetFamily) var family
  let entry: LockEntry

  var body: some View {
    switch family {
    case .accessoryInline: inline
    default: pill
    }
  }

  /// A small pill, one line (user 2026-11-28: "a little pill, not anything obnoxious"): the moon and
  /// "Asleep till 7:00" at night, "Walk 200 to wake" in the morning, "Bed at 11:00" in the day.
  var pill: some View {
    HStack(spacing: 5) {
      Image(systemName: entry.pillIcon).font(.system(size: 12, weight: .semibold))
      Text(entry.pillText).font(.system(size: 14, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.75)
    }
    .padding(.horizontal, 11)
    .frame(height: 28)
    .background(AccessoryWidgetBackground().clipShape(Capsule()))
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .widgetAccentable()
    .containerBackground(for: .widget) { Color.clear }
  }

  /// One line over the clock.
  var inline: some View {
    Group {
      switch entry.phase {
      case .night: Label("Asleep till \(clock(entry.until))", systemImage: "moon.fill")
      case .morning: Label("\(entry.wake) to wake them", systemImage: "figure.walk")
      default: Label(entry.detail, systemImage: "moon")
      }
    }
    .containerBackground(for: .widget) { Color.clear }
  }
}

struct LocturneLockWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "LocturneLock", provider: LockProvider()) { entry in
      LockScreenView(entry: entry)
    }
    .configurationDisplayName("Apps asleep")
    .description("What your apps are doing, and what wakes them.")
    .supportedFamilies([.accessoryRectangular, .accessoryInline])
  }
}

// MARK: - Nightstand (StandBy) and Home Screen

struct NightstandView: View {
  let entry: LockEntry

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(entry.phase == .night ? "WAKES AT" : entry.phase == .morning ? "WAITING ON" : "BEDTIME")
        .font(.system(size: 11, weight: .semibold))
        .tracking(1.2)
        .foregroundStyle(.secondary)
      switch entry.phase {
      case .night:
        Text(clock(entry.until)).font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
        Text(timerInterval: entry.left, countsDown: true)
          .font(.system(size: 13, weight: .medium).monospacedDigit())
          .foregroundStyle(.secondary)
      case .morning:
        Text(entry.wake).font(.system(size: 22, weight: .bold, design: .rounded)).lineLimit(2).minimumScaleFactor(0.7)
      case .day:
        Text(clock(entry.until)).font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
        if entry.mornings > 0 { Text("Morning \(entry.mornings)").font(.system(size: 13, weight: .medium)).foregroundStyle(.secondary) }
      case .off:
        Text(entry.detail).font(.system(size: 15, weight: .semibold)).lineLimit(2)
      }
      Spacer(minLength: 0)
      LocPeek(awake: entry.phase != .night)
        .frame(maxWidth: .infinity)
        .frame(height: 44)
        .widgetAccentable()
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    // On the Home Screen: the app's night sky. In StandBy (no background) and in tinted/clear modes,
    // nothing: StandBy's night mode turns it red, so it's drawn without a colour of its own.
    .containerBackground(for: .widget) {
      LinearGradient(colors: [Color(red: 0.024, green: 0.043, blue: 0.094), Color(red: 0.09, green: 0.14, blue: 0.27)], startPoint: .top, endPoint: .bottom)
    }
  }
}

struct LocturneNightstandWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "LocturneNightstand", provider: LockProvider()) { entry in
      NightstandView(entry: entry)
    }
    .configurationDisplayName("Loc")
    .description("Loc, your bedtime and when your apps wake. Made for StandBy on the nightstand.")
    .supportedFamilies([.systemSmall])
  }
}

@main
struct LocturneWidgets: WidgetBundle {
  var body: some Widget {
    LocturneLockWidget()
    LocturneNightstandWidget()
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) {
      LocturneAlarmActivity()
    }
    #endif
  }
}
