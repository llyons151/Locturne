import ExpoModulesCore
import FamilyControls
import ManagedSettings
import SwiftUI
import UIKit

/**
 The Block now victory, drawn natively (user 2026-11-30, Block glow lab take 3 "Wake-up", with
 the length where "They're up." was). It lives in this module because only `Label(token)` can
 draw the apps that slept, and this module already reads the saved selections.

 One clock drives everything, in order, never two things on top of each other:
 1. Black covers Home completely.
 2. A blue liquid glow climbs both sides of the screen from the bottom and meets at the island
    in a ripple (user-asked glow, this screen only: CLAUDE.md).
 3. "Blocked for", the length, the apps (waking one by one), the times, then Done come into focus.
 Done: everything fades back into the black, then the black lifts off Home, then `onDone`.
 */
public class BlockWonModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BlockWon")

    View(BlockWonView.self) {
      Events("onDone")

      Prop("selectionId") { (view: BlockWonView, id: String) in
        view.model.selectionId = id
        view.model.loadIcons()
      }
      Prop("kicker") { (view: BlockWonView, text: String) in
        view.model.kicker = text
      }
      Prop("length") { (view: BlockWonView, text: String) in
        view.model.length = text
      }
      Prop("times") { (view: BlockWonView, text: String) in
        view.model.times = text
      }
      Prop("doneLabel") { (view: BlockWonView, text: String) in
        view.model.doneLabel = text
      }
      // Developer → Block victory: scales every step, in and out.
      Prop("speed") { (view: BlockWonView, speed: Double) in
        view.model.speed = max(0.25, speed)
      }
      Prop("haptics") { (view: BlockWonView, on: Bool) in
        view.model.haptics = on
      }
    }
  }
}

/// Every step, in seconds at speed 1, measured from the moment the view is on screen.
private enum Step {
  static let cover = 0.6
  static let riseAt = 0.75
  static let riseDur = 1.4
  static let meetAt = 2.05
  static let rippleDur = 1.1
  static let kickerAt = 2.2
  static let lengthAt = 2.35
  static let rowAt = 2.6
  static let wakeAt = 2.95
  static let wakeStep = 0.18
  static let wakeDur = 0.45
  static let focusDur = 0.6
  // The way out, from the Done tap: the words and glow go into the black, then the black lifts.
  static let outDur = 0.4
  static let uncoverAt = 0.45
  static let uncoverDur = 0.55

  static func timesAt(icons: Int) -> Double { wakeAt + Double(max(icons, 1)) * wakeStep + 0.15 }
  static func doneAt(icons: Int) -> Double { timesAt(icons: icons) + 0.25 }
}

/// How many of the picks show as icons; the rest are a "+N".
private let shownIcons = 4

final class BlockWonModel: ObservableObject {
  @Published var kicker = "Blocked for"
  @Published var length = ""
  @Published var times = ""
  @Published var doneLabel = "Done"
  @Published private(set) var icons: [PickedItem] = []
  @Published private(set) var extra = 0
  @Published private(set) var start: Date?
  @Published private(set) var leaveAt: Date?
  var speed = 1.0
  var haptics = true
  var selectionId = ""
  var safeTop: CGFloat = 0
  var safeBottom: CGFloat = 0
  var reduced = false
  /// True while the view is in a window. Icons are only made then: a `Label(token)` made off
  /// screen can come up blank and never ask iOS again (BlockedAppsView has the same rule).
  var isLive = false
  var onDone: (() -> Void)?
  private var pending: [DispatchWorkItem] = []

  func loadIcons() {
    guard isLive, !selectionId.isEmpty else { return }
    let all: [PickedItem] = savedSelection(id: selectionId).map { selection in
      selection.applicationTokens.map(PickedItem.app)
        + selection.categoryTokens.map(PickedItem.category)
        + selection.webDomainTokens.map(PickedItem.site)
    } ?? []
    icons = Array(all.prefix(shownIcons))
    extra = max(0, all.count - shownIcons)
  }

  /// Starts the clock, once, and the haptics that land with it.
  func begin() {
    guard start == nil else { return }
    start = Date()
    guard haptics, !reduced else { return }
    after(Step.meetAt) { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    after(Step.lengthAt + 0.15) { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    for i in 0..<max(icons.count, 0) {
      after(Step.wakeAt + Double(i) * Step.wakeStep + 0.1) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred(intensity: 0.7)
      }
    }
  }

  func leave() {
    guard start != nil, leaveAt == nil else { return }
    leaveAt = Date()
    if haptics { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    after(Step.uncoverAt + Step.uncoverDur) { [weak self] in self?.onDone?() }
  }

  func cancel() {
    pending.forEach { $0.cancel() }
    pending = []
  }

  private func after(_ seconds: Double, _ run: @escaping () -> Void) {
    let item = DispatchWorkItem(block: run)
    pending.append(item)
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds / speed, execute: item)
  }
}

// MARK: - Curves

private func clamp(_ x: Double) -> Double { min(1, max(0, x)) }
private func progress(_ t: Double, _ at: Double, _ dur: Double) -> Double { clamp((t - at) / dur) }
private func easeInOut(_ x: Double) -> Double {
  let c = clamp(x)
  return c < 0.5 ? 4 * c * c * c : 1 - pow(-2 * c + 2, 3) / 2
}
private func easeOut(_ x: Double) -> Double { 1 - pow(1 - clamp(x), 3) }

private extension Color {
  init(hex: UInt32, opacity: Double = 1) {
    self.init(
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255,
      opacity: opacity)
  }
}

// MARK: - Screen

struct BlockWonScreen: View {
  @ObservedObject var model: BlockWonModel

  var body: some View {
    GeometryReader { geo in
      if let start = model.start {
        TimelineView(.animation) { context in
          let elapsed = context.date.timeIntervalSince(start) * model.speed
          let out = model.leaveAt.map { context.date.timeIntervalSince($0) * model.speed }
          frame(elapsed: elapsed, out: out, size: geo.size)
        }
      }
    }
    .ignoresSafeArea()
  }

  @ViewBuilder
  private func frame(elapsed: Double, out: Double?, size: CGSize) -> some View {
    // Reduce Motion: the black still covers Home, then everything is simply there.
    let t = model.reduced ? (elapsed < Step.cover ? 0 : 100) : elapsed
    let cover = out.map { 1 - easeInOut(progress($0, Step.uncoverAt, Step.uncoverDur)) } ?? easeInOut(elapsed / Step.cover)
    let shown = out.map { 1 - easeOut($0 / Step.outDur) } ?? 1
    let rise = easeInOut(progress(t, Step.riseAt, Step.riseDur)) * 1.18
    let ripple = progress(t, Step.meetAt, Step.rippleDur)
    let count = model.icons.count
    let islandY: CGFloat = model.safeTop > 50 ? 29 : max(12, model.safeTop / 2)
    let corner: CGFloat = model.safeTop > 40 ? 55 : (model.safeTop > 20 ? 44 : 0)

    ZStack {
      Color.black.opacity(cover)

      EdgeGlow(time: elapsed, rise: rise, corner: corner)
        .opacity(shown)

      // Where the two sides meet: a soft ring spreading from the island.
      Circle()
        .fill(RadialGradient(
          colors: [Color(hex: 0xA0DCFF, opacity: 0.55), Color(hex: 0x3C78FF, opacity: 0.18), .clear],
          center: .center, startRadius: 0, endRadius: 20))
        .frame(width: 40, height: 40)
        .scaleEffect(0.5 + 13.5 * easeOut(ripple))
        .opacity(ripple > 0 && ripple < 1 ? (1 - ripple) * shown : 0)
        .position(x: size.width / 2, y: islandY)

      VStack(spacing: 0) {
        Text(model.kicker)
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(.white.opacity(0.7))
          .modifier(Focus(p: easeOut(progress(t, Step.kickerAt, Step.focusDur))))
        Text(model.length)
          .font(.system(size: 88, weight: .bold))
          .tracking(-3)
          .monospacedDigit()
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .foregroundStyle(.white)
          .padding(.horizontal, 20)
          .padding(.top, 6)
          .modifier(Focus(p: easeOut(progress(t, Step.lengthAt, Step.focusDur))))
        if count > 0 {
          HStack(spacing: 14) {
            ForEach(Array(model.icons.enumerated()), id: \.offset) { index, item in
              WakingIcon(item: item, p: progress(t, Step.wakeAt + Double(index) * Step.wakeStep, Step.wakeDur))
            }
            if model.extra > 0 {
              Text("+\(model.extra)")
                .font(.system(size: 17, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(.white.opacity(0.7))
                .frame(width: 58, height: 58)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.white.opacity(0.1)))
            }
          }
          .padding(.top, 30)
          .modifier(Focus(p: easeOut(progress(t, Step.rowAt, Step.focusDur))))
        }
        Text(model.times)
          .font(.system(size: 15))
          .monospacedDigit()
          .foregroundStyle(.white.opacity(0.5))
          .padding(.top, count > 0 ? 22 : 16)
          .modifier(Focus(p: easeOut(progress(t, Step.timesAt(icons: count), Step.focusDur))))
        Spacer(minLength: 0)
        let done = easeOut(progress(t, Step.doneAt(icons: count), Step.focusDur))
        Button { model.leave() } label: {
          Text(model.doneLabel)
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(.black)
            .frame(maxWidth: .infinity)
            .frame(height: 56)
            .background(Capsule().fill(.white))
        }
        .buttonStyle(PressScaleStyle())
        .padding(.horizontal, 24)
        .padding(.bottom, max(model.safeBottom, 16) + 8)
        .opacity(done)
        .offset(y: (1 - done) * 16)
        .allowsHitTesting(done > 0.9 && out == nil)
      }
      .padding(.top, size.height * 0.27)
      .frame(width: size.width, height: size.height)
      .opacity(shown)
    }
    .frame(width: size.width, height: size.height)
    .contentShape(Rectangle())
  }
}

/// Text coming into focus, as onboarding's lines do: from blurred and a little low.
private struct Focus: ViewModifier {
  let p: Double
  func body(content: Content) -> some View {
    content
      .opacity(p)
      .blur(radius: (1 - p) * 10)
      .offset(y: (1 - p) * 10)
  }
}

private struct PressScaleStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed ? 0.97 : 1)
      .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
  }
}

/// One app that slept: grey and dim, then in colour with a small bounce as it wakes.
private struct WakingIcon: View {
  let item: PickedItem
  let p: Double

  var body: some View {
    label
      .labelStyle(.iconOnly)
      .font(.system(size: 45))
      .imageScale(.large)
      .frame(width: 58, height: 58)
      .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: 14, style: .continuous)
          .strokeBorder(Color.white.opacity(0.14), lineWidth: 1 / UIScreen.main.scale))
      .saturation(p)
      .brightness(-0.45 * (1 - p))
      .scaleEffect(0.9 + 0.1 * p + 0.07 * sin(p * .pi))
  }

  @ViewBuilder
  private var label: some View {
    switch item {
    case .app(let token): Label(token)
    case .category(let token): Label(token)
    case .site(let token): Label(token)
    }
  }
}

/// The blue liquid edge (Apple Intelligence's, in blues): three rings of a slowly turning angular
/// gradient, wide and soft, narrower, and a crisp line, climbing from the bottom as `rise` goes
/// from 0 to past 1, and breathing once it's up.
private struct EdgeGlow: View {
  let time: Double
  let rise: Double
  let corner: CGFloat

  private static let blues: [Color] = [
    0x1630FF, 0x2A6BFF, 0x48B6FF, 0x3A4DFF, 0x1522C8, 0x2F8CFF, 0x7FD4FF, 0x2346FF, 0x1630FF,
  ].map { Color(hex: $0) }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: corner, style: .continuous)
    let breathe = 1 + 0.2 * sin(time * 1.75)
    let turn = Angle.degrees(time * 65)
    let counter = Angle.degrees(120 - time * 45)
    let lead = min(1, max(0.0001, rise))
    let tail = min(lead - 0.0001, max(0, rise - 0.18))

    ZStack {
      shape
        .strokeBorder(AngularGradient(colors: Self.blues, center: .center, angle: turn), lineWidth: 22 * breathe)
        .blur(radius: 22)
        .opacity(0.8)
      shape
        .strokeBorder(AngularGradient(colors: Self.blues, center: .center, angle: counter), lineWidth: 8 * breathe)
        .blur(radius: 8)
        .opacity(0.9)
      shape
        .strokeBorder(AngularGradient(colors: Self.blues, center: .center, angle: turn), lineWidth: 2.5)
        .blur(radius: 0.8)
        .opacity(0.85)
    }
    .mask(
      LinearGradient(
        stops: [
          .init(color: .black, location: 0),
          .init(color: .black, location: tail),
          .init(color: .clear, location: lead),
        ],
        startPoint: .bottom, endPoint: .top))
    .drawingGroup()
    .allowsHitTesting(false)
  }
}

// MARK: - The Expo view

class BlockWonView: ExpoView {
  let model = BlockWonModel()
  let onDone = EventDispatcher()
  private let host: UIHostingController<BlockWonScreen>

  required init(appContext: AppContext? = nil) {
    host = UIHostingController(rootView: BlockWonScreen(model: model))
    super.init(appContext: appContext)
    model.onDone = { [weak self] in self?.onDone([:]) }
    backgroundColor = .clear
    host.view.backgroundColor = .clear
    if #available(iOS 16.4, *) { host.safeAreaRegions = [] }
    addSubview(host.view)
  }

  deinit {
    model.cancel()
  }

  // As BlockedAppsView: hang the hosting controller off the real view controller, and only
  // make icons (and start the clock) once in a window.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard let window else {
      host.willMove(toParent: nil)
      host.removeFromParent()
      model.isLive = false
      return
    }
    if host.parent == nil, let parent = owningViewController {
      parent.addChild(host)
      host.didMove(toParent: parent)
    }
    model.safeTop = window.safeAreaInsets.top
    model.safeBottom = window.safeAreaInsets.bottom
    model.reduced = UIAccessibility.isReduceMotionEnabled
    model.isLive = true
    model.loadIcons()
    model.begin()
  }

  private var owningViewController: UIViewController? {
    var responder: UIResponder? = next
    while let current = responder {
      if let controller = current as? UIViewController { return controller }
      responder = current.next
    }
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host.view.frame = bounds
  }
}
