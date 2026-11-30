import type { BlockWonViewProps } from './BlockWonView.types';

export type { BlockWonViewProps };

export const isBlockWonViewAvailable = false;

/** iOS-only; elsewhere the screen plays its React fallback. */
export function BlockWonView(_props: BlockWonViewProps) {
  return null;
}
