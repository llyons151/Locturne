import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { requestSyncLock } from '@/lib/lock-controller';
import { isScreenTimeAvailable, sharedGet, sharedSet, SHIELD_LOC_KEY, shieldArtFile } from '@/lib/screen-time';
import type { ShieldArt } from '@/lib/shield-copy';

/**
 * The block screen's picture (user, 2026-11-30: "do the black ones with stars"): Loc doing what
 * the screen asks, in front of the moon with stars around it, one picture per state
 * (docs/shield-50, "Every state"). The shield extension can only load an image from the app
 * group's folder, so all of them are copied there once and `SHIELD_LOC_KEY` set; until then the
 * shield keeps the moon icon or the method symbol.
 */
const APP_GROUP = 'group.com.lukelyons.locturne';
/** Bump when the pictures change, so phones copy the new ones over the old. */
const VERSION = 1;

const ART: Record<ShieldArt, number> = {
  steps: require('@/assets/images/shield-loc/steps.png'),
  dance: require('@/assets/images/shield-loc/dance.png'),
  scan: require('@/assets/images/shield-loc/scan.png'),
  place: require('@/assets/images/shield-loc/place.png'),
  pushups: require('@/assets/images/shield-loc/pushups.png'),
  pullups: require('@/assets/images/shield-loc/pullups.png'),
  bench: require('@/assets/images/shield-loc/bench.png'),
  grass: require('@/assets/images/shield-loc/grass.png'),
  sun: require('@/assets/images/shield-loc/sun.png'),
  pet: require('@/assets/images/shield-loc/pet.png'),
  bed: require('@/assets/images/shield-loc/bed.png'),
  downtime: require('@/assets/images/shield-loc/downtime.png'),
  sleep: require('@/assets/images/shield-loc/sleep.png'),
  instagram: require('@/assets/images/shield-loc/instagram.png'),
  tiktok: require('@/assets/images/shield-loc/tiktok.png'),
  locked: require('@/assets/images/shield-loc/locked.png'),
};

async function copyShieldArt(): Promise<void> {
  const root = Paths.appleSharedContainers?.[APP_GROUP];
  if (!root) return;
  if (sharedGet<number>(SHIELD_LOC_KEY) === VERSION) return;
  for (const [art, module] of Object.entries(ART) as [ShieldArt, number][]) {
    const dest = new File(root, shieldArtFile(art, VERSION));
    if (dest.exists) continue;
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    if (!asset.localUri) return;
    new File(asset.localUri).copy(dest);
  }
  sharedSet(SHIELD_LOC_KEY, VERSION);
  // Rewrites every shield with its picture (with any other sync asked for now).
  requestSyncLock();
}

/** At launch, puts Loc's pictures where the block screen can read them. */
export function useShieldLoc(): void {
  useEffect(() => {
    if (Platform.OS !== 'ios' || !isScreenTimeAvailable()) return;
    copyShieldArt().catch(() => {
      // The copy failed: the shield keeps its moon icon or method symbol.
    });
  }, []);
}
