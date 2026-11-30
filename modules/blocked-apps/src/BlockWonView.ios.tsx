import { requireNativeView, requireOptionalNativeModule } from 'expo';

import type { BlockWonViewProps } from './BlockWonView.types';

export type { BlockWonViewProps };

/**
 * False on a build made before this view existed: its JS loads over Metro, but the Swift isn't
 * in the binary until the next build. The screen then plays its React fallback.
 */
export const isBlockWonViewAvailable =
  globalThis.expo?.getViewConfig?.('BlockWon') != null || requireOptionalNativeModule('BlockWon') != null;

const NativeView = isBlockWonViewAvailable ? requireNativeView<Omit<BlockWonViewProps, 'onDone'> & { onDone?: () => void }>('BlockWon') : null;

export function BlockWonView(props: BlockWonViewProps) {
  return NativeView ? <NativeView {...props} /> : null;
}
