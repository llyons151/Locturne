import { requireOptionalNativeModule } from 'expo';

/** Absent in a build from before the widgets (or in tests): then there's nothing to redraw. */
const native = requireOptionalNativeModule<{ reload(): void }>('WidgetReload');

/** Asks iOS to redraw Locturne's widgets from the App Group (src/lib/widget-state.ts). */
export function reloadWidgets() {
  native?.reload();
}
