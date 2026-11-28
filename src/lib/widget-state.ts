import { Platform } from 'react-native';

import { reloadWidgets } from '../../modules/widget-reload';
import { getMorningsWon } from './morning-proof';
import { onLockChange, readLock, routineAt } from './lock-controller';
import { sharedGet, sharedSet } from './screen-time';
import { widgetTimeline, type WidgetState } from './widget-timeline';

/**
 * What the widgets show (targets/LocturneWidget; user 2026-11-28: a Lock Screen widget and a
 * StandBy one): the lock's next few days as a timeline, written to the App Group whenever the lock
 * changes, so the widget can step from evening to night to morning on its own with the app closed.
 * A morning lasts until it's proven, and only the app (or the shield's "I'm up") knows that, so a
 * proof writes the timeline again and the morning entry gives way to the day.
 */
export const WIDGET_KEY = 'locturne.widget';

/** Writes the timeline and asks the widgets to redraw, only when it changed. */
export function writeWidgetState(now = new Date()) {
  if (Platform.OS !== 'ios') return;
  try {
    const next = widgetTimeline(now, readLock, routineAt, getMorningsWon);
    // Compared without the first entry's start, which moves with every call.
    const sameAs = (s: WidgetState | null | undefined) =>
      !!s && JSON.stringify({ ...s, entries: s.entries.slice(1) }) === JSON.stringify({ ...next, entries: next.entries.slice(1) }) && s.entries[0]?.phase === next.entries[0]?.phase;
    if (sameAs(sharedGet<WidgetState>(WIDGET_KEY))) return;
    sharedSet(WIDGET_KEY, next);
    reloadWidgets();
  } catch {
    // A widget that's a little behind is fine; the lock must never fail over it.
  }
}

/** At launch: keep the widgets in step with every lock change from here on. */
export function startWidgetSync(): () => void {
  writeWidgetState();
  return onLockChange(() => writeWidgetState());
}
