import type { ViewProps } from 'react-native';

/** The Block now victory, drawn natively (ios/BlockWonModule.swift). */
export type BlockWonViewProps = ViewProps & {
  /** The selection whose apps slept: their icons wake one by one. */
  selectionId: string;
  /** "Blocked for". */
  kicker: string;
  /** "2h 10m". */
  length: string;
  /** "3:40 pm → 5:50 pm". */
  times: string;
  doneLabel?: string;
  /** Developer → Block victory: scales every step. */
  speed?: number;
  haptics?: boolean;
  /** Done's way out has finished: Home is showing again, with nothing over it. */
  onDone?: () => void;
};
