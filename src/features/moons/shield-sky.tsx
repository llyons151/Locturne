import { File, Paths } from 'expo-file-system';
import { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { MOON_PADS, MoonFace, MoonHalo, restingMoonDisc, SkyPicture } from '@/components/night-sky';
import { requestSyncLock } from '@/lib/lock-controller';
import { sharedGet, sharedSet, SHIELD_SKY_KEY } from '@/lib/screen-time';

import { useMoon } from './moon-theme';
import { lookKey } from './shiny-look';

/*
 * Developer test (user, 2026-11-30): the block screen behind Home's sky, so it looks like the app.
 * Apple's shield has no background picture, only a colour; iOS can make a colour out of a picture
 * (`UIColor(patternImage:)`), which the extension does when the config names one
 * (`locturneBackgroundImage`). Unproven: iOS draws the shield in its own process and may drop it.
 *
 * Home's sky and resting moon are drawn off screen and captured at one pixel a point, so one tile
 * covers the phone it was made on and the extension stays well inside its memory (a 3x picture of
 * the screen alone would be ~14 MB decoded against its ~6 MB).
 */
const APP_GROUP = 'group.com.lukelyons.locturne';
/** Room for the pictures to decode before the snapshot. */
const SETTLE_MS = 600;

/** Whether the shield wears the sky. */
export const shieldSkyOn = () => !!sharedGet<string>(SHIELD_SKY_KEY);

/** Off: the shield goes back to plain black. On is `ShieldSkyMaker`'s job, once it has a picture. */
export function shieldSkyOff(): void {
  sharedSet(SHIELD_SKY_KEY, null);
  requestSyncLock();
}

/** Drawn while `make` is set: Home's sky with the worn moon, captured into the app group, then `onDone`. */
export function ShieldSkyMaker({ make, onDone }: { make: boolean; onDone: (ok: boolean) => void }) {
  const { width, height } = useWindowDimensions();
  const moon = useMoon();
  const shot = useRef<View>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!make) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const root = Paths.appleSharedContainers?.[APP_GROUP];
        if (!root) throw new Error('no app group');
        const uri = await captureRef(shot, { format: 'png', width: Math.round(width), height: Math.round(height), result: 'tmpfile' });
        // A new name each time: the extension may cache a picture by its path.
        const name = `shield-sky-${Date.now()}.png`;
        new File(uri).copy(new File(root, name));
        const old = sharedGet<string>(SHIELD_SKY_KEY);
        if (old && old !== name) {
          const stale = new File(root, old);
          if (stale.exists) stale.delete();
        }
        sharedSet(SHIELD_SKY_KEY, name);
        requestSyncLock();
        if (live) done.current(true);
      } catch (error) {
        if (__DEV__) console.warn('shield sky', error);
        if (live) done.current(false);
      }
    }, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [make, width, height]);

  if (!make) return null;
  // The moon resting at the bottom edge, as on Home (NightSky's `risingMoon`, unsunk), moved and sized by the moon's look.
  const disc = restingMoonDisc(width, height);
  const cx = disc.cx + (moon.cx - 0.5) * width;
  const frost = disc.r * 2 * MOON_PADS.frost * moon.scale;
  const halo = disc.r * 2 * MOON_PADS.glow * moon.scale;
  return (
    <View style={styles.offstage} pointerEvents="none">
      <View ref={shot} collapsable={false} style={{ width, height, overflow: 'hidden', backgroundColor: '#000000' }}>
        <SkyPicture key={lookKey(moon)} moon={moon} />
        <View style={[styles.layer, { left: cx - halo / 2, top: disc.cy - halo / 2 }]}>
          <MoonHalo moon={moon} size={halo} />
        </View>
        <View style={[styles.layer, { left: cx - frost / 2, top: disc.cy - frost / 2, width: frost, height: frost }]}>
          <MoonFace moon={moon} box={frost} still />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  offstage: { position: 'absolute', left: -10000, top: 0 },
  layer: { position: 'absolute' },
});
