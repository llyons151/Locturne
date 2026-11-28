import ExpoModulesCore
import WidgetKit

/// Redraws Locturne's widgets (targets/LocturneWidget) after the app writes a new timeline to the
/// App Group (src/lib/widget-state.ts). Reloads from the app in the foreground don't count against
/// the widgets' daily budget.
public class WidgetReloadModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WidgetReload")

    Function("reload") {
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
