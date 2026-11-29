import { type WakeMethod } from '@/lib/routine';

import { type MethodOption } from './method-options';

/** The picked way's one setting, as a link under its name: "200 steps", "Set up code". */
export type MethodSetup = { label: string; hint: string; onPress: () => void };

export type MethodPickerProps = {
  /** Every way to get up, in order. */
  options: MethodOption[];
  /** The way picked. */
  selected: WakeMethod;
  /** The line under its name when it has no setting ("From 7 am"). */
  detail: string;
  /** Its setting, which replaces `detail` and opens on its own when tapped. */
  setup: MethodSetup | null;
};
