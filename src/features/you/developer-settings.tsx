'use no memo';
// Reads the App Group stores during render (the test lock, moons), which change outside React.

import { SymbolView } from 'expo-symbols';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canChooseTrackingEngine, getTrackingEngine, setTrackingEngine } from '../../../modules/pose-camera';

import { MenuRow, SwitchRow } from '@/components/controls';
import { sym, ValueRow } from '@/components/grouped-list';
import { Text } from '@/components/text';
import * as haptic from '@/lib/haptics';
import { testRing } from '@/lib/alarm/controller';
import { ALARMS_READY } from '@/lib/alarm/flag';
import { getRoutine, type WakeMethod } from '@/lib/routine';
import { testLockShield } from '@/lib/shield-copy';
import { getReelFrame, setReelFrameOn } from '@/lib/reel-frame';
import { measureReelFrame } from 'reel-frame';
import { backupAvailable, hasCloudAccount, readBackup } from 'progress-backup';
import { parseProgress } from '@/lib/progress-sync';
import { methodInUse } from '@/lib/scan-code';
import { endTestLock, getTestLock, isScreenTimeAvailable, startTestLock } from '@/lib/screen-time';
import { DisplayFont, Gap, Nocturne, Space, Type } from '@/theme';

import { MOON_RENDER_STYLES, setMoonRender, useMoonRender } from '@/features/dev/moon-render/moon-render';
import { BlockWonSection } from '@/features/dev/block-won/block-won-section';
import { RehearsalSection } from '@/features/dev/rehearsal/rehearsal-section';
import { backToRealApp, SHOT_GROUPS } from '@/features/dev/screenshots/screenshot-pages';
import { LAB_METHODS } from '@/features/dev/wake-lab/wake-lab';
import { dropCountedTest, fakeTheMorning, startCountedTest } from '@/features/dev/wake-lab/wake-preview';
import { devEarnAll, devEarnNext, devForgetMoons, devSeedHistory, devSeedRunHistory, getMoonsAsPage, ownsMoon, setMoonsAsPage } from '@/features/moons/moon-collection';
import { armMoonSim, isMoonSimArmed } from '@/features/moons/moon-sim';
import { DEFAULT_MOON, getWornMoon, useMoon } from '@/features/moons/moon-theme';
import { replaceProgressBackup } from '@/features/moons/progress-backup';
import { ShieldSkyMaker, shieldSkyOff, shieldSkyOn } from '@/features/moons/shield-sky';
import { devCatchAllShinies, devCatchShiny, devResetShiny } from '@/features/moons/shiny-store';
import { setShinyNext, shinyNextOn } from '@/features/moons/shiny-dev';
import { MOONS } from '@/features/moons/moon-data';
import { getMorningsWon } from '@/lib/morning-proof';
import { readLock } from '@/lib/lock-controller';
import { getStreak, prevKey } from '@/lib/streak';
import { devPayoffShownThrough, duePayoffKey } from '@/features/wake/open-payoff';

import { SETTINGS_BG } from './settings-actions';

/**
 * Settings' Developer page (dev and preview builds only, app/(dev)/developer.tsx): every dev and
 * preview tool that used to fold open at the bottom of Settings, on a page of its own now that
 * Settings is Apple's own list (you-screen.ios.tsx).
 */

function preview(href: Href, method?: WakeMethod) {
  fakeTheMorning(method);
  // Home is the tab next door: switch to it rather than stack a second Home.
  if (href === '/') router.navigate('/');
  else router.push(href);
}

const METHOD_ICONS: Record<WakeMethod, ReturnType<typeof sym>> = {
  steps: sym('figure.walk', 'directions_walk'),
  dance: sym('figure.dance', 'taunt'),
  scan: sym('barcode.viewfinder', 'barcode_scanner'),
  place: sym('mappin.and.ellipse', 'location_on'),
  pushups: sym('figure.strengthtraining.functional', 'fitness_center'),
  downtime: sym('hourglass', 'hourglass_empty'),
  pullups: sym('figure.climbing', 'sports_gymnastics'),
  bench: sym('figure.strengthtraining.traditional', 'exercise'),
  grass: sym('leaf', 'grass'),
  sun: sym('sun.max', 'wb_sunny'),
  pet: sym('pawprint', 'pets'),
  bed: sym('bed.double', 'bed'),
};

/**
 * The bedtime apps really sleep, then Home's test morning for `method` (user 2026-10-28: test it
 * as it really appears, from Home's button); winning it wakes them (`pretendWoke`).
 */
function testLock(method: WakeMethod, counted = false) {
  if (!isScreenTimeAvailable()) return Alert.alert('iPhone only', 'The test lock needs Screen Time, so run it on the phone.');
  // Tests the real thing (user 2026-10-29): with no code or place set up, the test morning fell
  // back on a made-up one that can never be reached.
  if (methodInUse(method) !== method) {
    const ask =
      method === 'scan'
        ? { title: 'No code yet', body: 'The test scans your real code, so set one up first.', button: 'Set up a code', to: '/code' as const }
        : method === 'bed'
          ? { title: 'No bed photo yet', body: 'The test checks your real bed, so set up its photo first.', button: 'Set up the photo', to: '/bed-setup' as const }
          : { title: 'No place yet', body: 'The test checks you in at your real place, so pick one first.', button: 'Pick a place', to: '/place-pick' as const };
    return Alert.alert(ask.title, ask.body, [
      { text: 'Not now', style: 'cancel' },
      { text: ask.button, onPress: () => router.push(ask.to) },
    ]);
  }
  const begin = (run?: { mornings: number; streak: number }) => {
    const { words, tap } = testLockShield(method, getRoutine());
    if (!startTestLock(method, words, tap)) {
      return Alert.alert('Nothing to lock', 'Allow Screen Time and pick some bedtime apps in Apps first. The test locks those.');
    }
    if (run) {
      // The mornings before this one, made up; this morning's real proof waits out the test.
      const key = readLock().morningKey;
      startCountedTest(key, devSeedRunHistory(run.mornings, run.streak, key, false));
      devPayoffShownThrough(prevKey(key));
      replaceProgressBackup();
    }
    haptic.done();
    preview('/', method);
  };
  if (!counted) return begin();
  askRun(
    { mornings: 'Mornings got up before this one. Their moons come unlocked.', go: 'Start' },
    (mornings, streak) => begin({ mornings, streak }),
  );
}

/** A whole number typed into a prompt, or `fallback` for anything else. */
function typedCount(text: string | undefined, fallback: number): number {
  const n = Number.parseInt((text ?? '').trim(), 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 2000) : fallback;
}

/**
 * Two of Apple's prompts (user 2026-11-25: wake-up posts that line up): how many mornings, then
 * how many of them in a row. Both start at the phone's own.
 */
function askRun(words: { mornings: string; go: string }, go: (mornings: number, streak: number) => void) {
  if (typeof Alert.prompt !== 'function') return Alert.alert('iPhone only', 'The prompts are iOS alerts.');
  const today = readLock().morningKey;
  const ownMornings = getMorningsWon();
  const ownStreak = getStreak(today);
  Alert.prompt(
    'Mornings',
    words.mornings,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Next',
        onPress: (text?: string) => {
          const mornings = typedCount(text, ownMornings);
          Alert.prompt(
            'Streak',
            `How many of those ${mornings} in a row, up to yesterday. Fewer than all of them leaves one missed morning before the run.`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: words.go, onPress: (t?: string) => go(mornings, Math.min(mornings, typedCount(t, Math.min(ownStreak, mornings)))) },
            ],
            'plain-text',
            String(Math.min(ownStreak, mornings)),
            'number-pad',
          );
        },
      },
    ],
    'plain-text',
    String(ownMornings),
    'number-pad',
  );
}

/**
 * Demo data's rows: `mornings` with a `streak` run, today's morning left as it is. The made-up
 * mornings count as celebrated, so Home doesn't open a payoff for yesterday's.
 */
function seedRun(mornings: number, streak: number) {
  const today = readLock().morningKey;
  devSeedRunHistory(mornings, streak, today, true);
  const due = duePayoffKey();
  if (due && due < today) devPayoffShownThrough(due);
  replaceProgressBackup();
  haptic.done();
}

/** One line per copy: its mornings, moons and proofs, or why there's nothing. */
function describeBackup(): string {
  if (!backupAvailable()) return 'Not in this build (or not on an iPhone).';
  const { cloud, keychain } = readBackup();
  const line = (name: string, json: string | null) => {
    const p = parseProgress(json);
    if (!p) return `${name}: nothing${json ? ' readable' : ''}`;
    return `${name}: ${p.won} mornings, ${Object.keys(p.owned).length} moons, ${p.proofs.length} proofs`;
  };
  return [line('iCloud', cloud), line('Keychain', keychain), hasCloudAccount() ? 'Signed in to iCloud' : 'Not signed in to iCloud'].join('\n');
}

export function DeveloperSettings() {
  const insets = useSafeAreaInsets();
  const moon = useMoon();
  const render = useMoonRender();
  const [testRun, setTestRun] = useState(getTestLock);
  const [moonsAsPage, setAsPage] = useState(getMoonsAsPage);
  const [reelFrame, setReel] = useState(getReelFrame);
  const [tracking, setTracking] = useState(getTrackingEngine);
  const [shinyNext, setShinyNextState] = useState(shinyNextOn);
  // The block screen behind Home's sky: on once its picture is made (features/moons/shield-sky.tsx).
  const [skyOn, setSkyOn] = useState(shieldSkyOn);
  const [makingSky, setMakingSky] = useState(false);
  const flipShiny = (part: 'payoff' | 'onOpen') => {
    haptic.tap();
    setShinyNext({ [part]: !shinyNextOn()[part] });
    setShinyNextState(shinyNextOn());
  };
  // The Reel frame's measured safe areas (modules/reel-frame), shown under the switch.
  const [measured, setMeasured] = useState<string | null>(null);
  // Only so the row's "On next open" shows straight away.
  const [, setArmed] = useState(false);
  // Only so Demo data's counts show the new ones straight away.
  const [, redraw] = useState(0);
  const refresh = useCallback(() => setTestRun(getTestLock()), []);
  useFocusEffect(refresh);
  const icon = (ios: Parameters<typeof sym>[0], android: Parameters<typeof sym>[1]) => ({ iconTint: Nocturne.text, icon: sym(ios, android) });

  return (
    <ScrollView
      style={styles.screen}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.content, { paddingTop: insets.top + Space.l, paddingBottom: insets.bottom + Gap.section }]}
    >
      <View style={styles.head}>
        <View style={styles.side}>
          <Pressable
            onPress={() => {
              haptic.tap();
              router.back();
            }}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <SymbolView name={sym('chevron.left', 'chevron_left')} size={13} weight="bold" tintColor={Nocturne.text2} />
          </Pressable>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Developer
        </Text>
        <View style={styles.side} />
      </View>

      {/* The Block now victory on a made-up block, with all its knobs (features/dev/block-won). */}
      <BlockWonSection Group={Group} icon={icon} />

      {/* Home's sky behind the block screen, as a test: iOS may not show it (features/moons/shield-sky.tsx). */}
      {isScreenTimeAvailable() ? (
        <Group
          label="Block screen"
          note={
            makingSky
              ? 'Drawing the sky…'
              : "Puts Home's sky and your moon behind the block screen. Apple only lets a block screen have a colour, so this turns the picture into one, and iOS may still show it black. Made for this phone's screen with the moon you're wearing now: switch it off and on again after changing moons. Test the lock to see it."
          }
        >
          <SwitchRow
            {...icon('photo', 'image')}
            title="Home's sky behind it"
            value={skyOn || makingSky}
            onChange={(on) => {
              haptic.tap();
              if (on) setMakingSky(true);
              else {
                shieldSkyOff();
                setSkyOn(false);
              }
            }}
            last
          />
        </Group>
      ) : null}
      <ShieldSkyMaker
        make={makingSky}
        onDone={(ok) => {
          setMakingSky(false);
          setSkyOn(ok);
          if (!ok) Alert.alert("Couldn't draw the sky", 'The block screen stays black.');
        }}
      />

      {/* Every screen the App Store set needs, made up and opened in one tap (features/dev/screenshots). */}
      <Fold title="Screenshot pages">
        {SHOT_GROUPS.map((group) => (
          <Group key={group.title} label={group.title}>
            {group.shots.map((shot) => (
              <ValueRow key={shot.label} {...icon('camera', 'photo_camera')} title={shot.label} value="" onPress={shot.open} last />
            ))}
          </Group>
        ))}
        <Group note="Turns the FAKE markings back on and puts Home back to the real state.">
          <ValueRow {...icon('arrow.uturn.backward', 'undo')} title="Back to the real app" value="" onPress={backToRealApp} last />
        </Group>
      </Fold>

      <Group
        label="Camera tracking"
        note={canChooseTrackingEngine
          ? `Selected: ${tracking === 'mediapipe' ? 'Google MediaPipe' : 'Apple Vision'}. Switch off to compare Apple Vision with MediaPipe when recording. Applies to all camera exercises on the next camera open and stays saved after closing the app. Apple Vision may lose the body during push-ups.`
          : 'Switching between Google MediaPipe and Apple Vision needs a new iOS build. The web preview uses MediaPipe.'}
      >
        {canChooseTrackingEngine ? (
          <SwitchRow
            {...icon('camera', 'photo_camera')}
            title="Use MediaPipe"
            value={tracking === 'mediapipe'}
            onChange={(on) => {
              const next = on ? 'mediapipe' : 'vision';
              if (setTrackingEngine(next)) setTracking(getTrackingEngine());
              else Alert.alert('Couldn’t change tracking', 'Your previous tracking choice is still selected. Try again.');
            }}
            last
          />
        ) : (
          <ValueRow
            {...icon('camera', 'photo_camera')}
            title="Tracking engine"
            value="Unavailable"
            onPress={() => Alert.alert('New iOS build needed', 'Install a build with the tracking switch to compare MediaPipe and Apple Vision.')}
            last
          />
        )}
      </Group>

      {/* Recording Reels: the whole app in a 9:16 box, so a screen recording fills a Reel uncropped (lib/reel-frame.ts). */}
      <Group
        label="Recording"
        note={
          'Squeezes the app into a 9:16 box at the bottom of the screen, for screen recordings that fill a Reel with nothing cut off. Crop the recording to the box. Stays on after closing the app until you switch it off.' +
          (measured ? `\n\n${measured}` : '')
        }
      >
        <SwitchRow
          {...icon('record.circle', 'fiber_manual_record')}
          title="Reel frame"
          value={reelFrame}
          onChange={(on) => {
            setReelFrameOn(on);
            setReel(on);
            setMeasured(null);
          }}
        />
        {/* The safe areas each layer is handed in the box: open Home first, so its screen-time pill is measured too. */}
        <ValueRow
          {...icon('ruler', 'straighten')}
          title="Measure the box"
          value=""
          onPress={() => void measureReelFrame().then((m) => setMeasured(m ?? 'Nothing to measure on this device.'))}
          last
        />
      </Group>

      {/* Phase A's reinstall test (features/moons/progress-backup.ts): what each copy holds. */}
      <Group
        label="Progress backup"
        note="What the iCloud and Keychain copies hold. Delete the app, reinstall it and open it: the mornings and moons should come back from these."
      >
        <ValueRow
          {...icon('icloud', 'cloud')}
          title="Show the copies"
          value=""
          onPress={() => Alert.alert('Progress backup', describeBackup())}
          last
        />
      </Group>

      {/* A lived-in app for recording demos: mornings got up and the moons they brought. */}
      <Group
        label="Demo data"
        note="31 mornings got up in a row, the last one yesterday, and the five moons they bring; or any count and streak you type, or none. Replaces this phone's real mornings and moons; today's morning is left as it is."
      >
        <ValueRow
          {...icon('calendar.badge.plus', 'event_available')}
          title="Make up 31 mornings"
          value=""
          onPress={() =>
            Alert.alert('Make up 31 mornings?', "This phone's real mornings and moons are replaced, and can't be brought back.", [
              { text: 'Not now', style: 'cancel' },
              {
                text: 'Make them up',
                style: 'destructive',
                onPress: () => {
                  devSeedHistory(31);
                  replaceProgressBackup();
                  haptic.done();
                },
              },
            ])
          }
          last
        />
        <ValueRow
          {...icon('number', 'pin')}
          title="Set mornings and streak"
          value={`${getMorningsWon()} · ${getStreak(readLock().morningKey)}`}
          onPress={() =>
            askRun(
              { mornings: "Mornings got up, counting today's if you've done it. Their moons come unlocked; this phone's real mornings and moons are replaced.", go: 'Set' },
              (mornings, streak) => {
                seedRun(mornings, streak);
                redraw((n) => n + 1);
              },
            )
          }
          last
        />
        <ValueRow
          {...icon('arrow.counterclockwise', 'replay')}
          title="Reset mornings"
          value=""
          onPress={() =>
            Alert.alert('Reset mornings?', "Mornings, streak and moons go back to none. Today's wake-up, if you've done it, stays.", [
              { text: 'Not now', style: 'cancel' },
              {
                text: 'Reset',
                style: 'destructive',
                onPress: () => {
                  seedRun(0, 0);
                  redraw((n) => n + 1);
                },
              },
            ])
          }
          last
        />
      </Group>

      {/* Wear any moon, all unlocked, to test them (features/moons). */}
      <Group
        label="Moon"
        note="Wear any moon, unlocked or not. Unlock the next one and play the victory screen for it (the rare one once the ladder's done), earn the next one quietly, earn them all, or start over with none. The switch opens the collection as its own page instead of a sheet."
      >
        <ValueRow {...icon('moon.circle', 'dark_mode')} title="Moon" value={moon.name} onPress={() => router.push('/moons' as Href)} last />
        <SwitchRow
          {...icon('rectangle.portrait', 'crop_portrait')}
          title="Moons as a page"
          value={moonsAsPage}
          onChange={(on) => {
            setMoonsAsPage(on);
            setAsPage(on);
          }}
          last
        />
        <ValueRow
          {...icon('sunrise', 'wb_twilight')}
          title="Unlock a moon, with the payoff"
          value={isMoonSimArmed() ? 'On next open' : ''}
          onPress={() => {
            haptic.done();
            armMoonSim();
            setArmed(true);
            Alert.alert('Close Locturne', 'Swipe it away (or just leave it), then open it again. The new moon shows up as if you just won the morning.');
          }}
          last
        />
        {ALARMS_READY ? (
          <ValueRow
            {...icon('alarm', 'alarm')}
            title="Test the alarm in a minute"
            value=""
            onPress={() => {
              haptic.done();
              testRing()
                .then((r) => Alert.alert(r === 'on' ? 'Set' : 'Not set', r === 'on' ? 'It rings in a minute. Lock the phone to hear it as you would in the morning.' : 'iOS said no. Allow alarms in Settings.'))
                .catch(() => {});
            }}
            last
          />
        ) : null}
        <ValueRow
          {...icon('plus.circle', 'add_circle')}
          title="Earn the next moon"
          value=""
          onPress={() => {
            haptic.done();
            devEarnNext();
          }}
          last
        />
        <ValueRow
          {...icon('sparkles', 'auto_awesome')}
          title="Earn every moon"
          value=""
          onPress={() => {
            haptic.done();
            devEarnAll();
          }}
          last
        />
        <ValueRow
          {...icon('arrow.counterclockwise', 'replay')}
          title="Forget my moons"
          value=""
          onPress={() => {
            haptic.tap();
            devForgetMoons();
            replaceProgressBackup();
          }}
          last
        />
        <ValueRow
          {...icon('sparkle', 'auto_awesome')}
          title="Catch the worn moon's shiny"
          value=""
          onPress={() => {
            haptic.done();
            const id = getWornMoon().id;
            devCatchShiny(id, new Date().toISOString().slice(0, 10), Math.max(1, getMorningsWon()), id === DEFAULT_MOON.id || ownsMoon(id));
          }}
          last
        />
        <ValueRow
          {...icon('sparkles', 'auto_awesome')}
          title="Unlock every shiny"
          value=""
          onPress={() => {
            haptic.done();
            // Every moon you have (Moonlight always): a locked moon can't have its shiny.
            const ids = MOONS.filter((m) => m.id === DEFAULT_MOON.id || ownsMoon(m.id)).map((m) => m.id);
            devCatchAllShinies(ids, new Date().toISOString().slice(0, 10), Math.max(1, getMorningsWon()));
          }}
          last
        />
        <ValueRow
          {...icon('arrow.counterclockwise', 'replay')}
          title="Forget my shinies"
          value=""
          onPress={() => {
            haptic.tap();
            devResetShiny();
            replaceProgressBackup();
          }}
          last
        />
      </Group>

      {/* Shown only, nothing caught (shiny-dev.ts): the payoff's shiny reveal on demand. */}
      <Group label="Shiny reveal" note="Plays the payoff's shiny reveal with the moon you're wearing. Nothing is caught or switched on, and each switch turns itself off once it has played.">
        <ValueRow {...icon('sparkles', 'auto_awesome')} title="Shiny on next open" value={shinyNext.onOpen ? 'On' : 'Off'} onPress={() => flipShiny('onOpen')} last />
        <ValueRow {...icon('sparkles', 'auto_awesome')} title="Shiny on next payoff" value={shinyNext.payoff ? 'On' : 'Off'} onPress={() => flipShiny('payoff')} last />
      </Group>

      {/* Dev test (user, 2026-11-07): the Blender moon renders on the phone (features/dev/moon-render). */}
      <Group
        label="Moon render test"
        note="The 3D renders in place of today's moon, on the Eclipse, Crescent and Harvest Moon only: wear one of those to see it. Behind the frost blurs the render like the sky's frosted glass, the way today's moons look."
      >
        <MenuRow
          {...icon('circle.lefthalf.filled', 'contrast')}
          title="Render"
          value={render.style}
          options={MOON_RENDER_STYLES}
          onChange={(style) => {
            haptic.tap();
            setMoonRender({ style });
          }}
          last
        />
        <SwitchRow
          {...icon('aqi.medium', 'blur_on')}
          title="Behind the frost"
          value={render.frost}
          onChange={(frost) => setMoonRender({ frost })}
          last
        />
      </Group>

      {/* The whole onboarding again from the first screen. */}
      <Group note="The whole onboarding again from the start. Finishing it saves its answers as your routine.">
        <ValueRow {...icon('arrow.counterclockwise', 'replay')} title="Redo onboarding" value="" onPress={() => router.push('/onboarding?paywall=1')} last />
      </Group>
      {/* Not live (lib/feeds/flag.ts, docs/FEEDS_ONLY.md): only here until FEEDS_READY. */}
      <Group label="Feeds only" note="Not live yet. Instagram and YouTube without Reels, Explore or Shorts. Needs an iOS build with the web view.">
        <ValueRow {...icon('rectangle.stack', 'view_agenda')} title="Feeds only" value="" onPress={() => router.push('/feeds' as Href)} last />
      </Group>

      {/* A real lock on the bedtime apps, woken by one method (wake-lab.tsx). */}
      {testRun ? (
        <Group label="Morning unlocks" note="A test lock is still on. Your bedtime apps stay asleep until its test morning on Home is won, or it's ended here.">
          <ValueRow {...icon('lock', 'lock')} title="Back to the test morning" value="" onPress={() => preview('/', testRun.method as WakeMethod)} last />
          <ValueRow
            {...icon('lock.open', 'lock_open')}
            title="End the test lock"
            value=""
            onPress={() => {
              haptic.tap();
              endTestLock();
              dropCountedTest();
              refresh();
            }}
            last
          />
        </Group>
      ) : (
        <Group
          label="Morning unlocks"
          note="Your bedtime apps sleep right away, for real. First set the mornings and streak before this one (their moons come unlocked), then win Home's test morning: it counts as today's real wake-up, so the payoff, any new moon and the streak play out as normal. Exit test puts today back as it was."
        >
          {LAB_METHODS.map((m) => (
            <ValueRow key={m.value} iconTint={Nocturne.text} icon={METHOD_ICONS[m.value]} title={m.title} value="" onPress={() => testLock(m.value, true)} last />
          ))}
        </Group>
      )}
      {!testRun ? (
        <Group
          label="Morning unlocks with a shiny"
          note="The same test lock, and when you win it the payoff reveals your worn moon's shiny. Nothing is caught."
        >
          {LAB_METHODS.map((m) => (
            <ValueRow
              key={`shiny-${m.value}`}
              iconTint={Nocturne.text}
              icon={METHOD_ICONS[m.value]}
              title={`${m.title} ✨`}
              value=""
              onPress={() => {
                setShinyNext({ payoff: true });
                setShinyNextState(shinyNextOn());
                testLock(m.value);
              }}
              last
            />
          ))}
        </Group>
      ) : null}

      {/* A real night of minutes from iOS, run with Locturne closed (features/dev/rehearsal). */}
      <View style={styles.divider} />
      <View style={styles.carded}>
        <RehearsalSection headingStyle={styles.label} icons={METHOD_ICONS} />
      </View>
    </ScrollView>
  );
}

/** One group of rows under a hairline: an optional small grey label over it and a grey note under it. */
function Group({ label, note, children }: { label?: string; note?: string; children: ReactNode }) {
  return (
    <>
      <View style={styles.divider} />
      {label ? (
        <Text style={styles.label} accessibilityRole="header">
          {label}
        </Text>
      ) : null}
      <View style={styles.group}>{children}</View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </>
  );
}

/** A heading row that folds its groups open and shut, closed to begin with. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => {
          haptic.tap();
          setOpen((was) => !was);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.fold, pressed && styles.pressed]}
      >
        <Text style={styles.foldText}>{title}</Text>
        <SymbolView name={sym(open ? 'chevron.down' : 'chevron.right', open ? 'expand_more' : 'chevron_right')} size={13} weight="semibold" tintColor={Nocturne.text3} />
      </Pressable>
      {open ? children : null}
    </>
  );
}

const CLOSE = 30;
const SIDE = 72;
/** Where a row's title starts: its inset, the icon and the gap after it (grouped-list.tsx). */
const TITLE_AT = Space.l + 22 + 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SETTINGS_BG },
  content: { paddingHorizontal: Gap.gutter - Space.l },
  pressed: { opacity: 0.7 },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: CLOSE, marginHorizontal: Space.l, marginBottom: Gap.block },
  close: { width: CLOSE, height: CLOSE, borderRadius: CLOSE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: Nocturne.frost },
  title: { ...DisplayFont, flex: 1, color: Nocturne.text, fontSize: 22, lineHeight: 28, textAlign: 'center' },
  side: { width: SIDE },
  group: { gap: Space.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: Nocturne.edge, marginHorizontal: Space.l, marginVertical: Space.l },
  carded: { marginHorizontal: Space.l },
  label: { ...Type.caption, color: Nocturne.text3, marginLeft: Space.l, marginBottom: Space.s },
  note: { ...Type.caption, color: Nocturne.text3, marginLeft: TITLE_AT, marginRight: Space.l, marginTop: Space.xs },
  fold: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.l },
  foldText: { flex: 1, color: Nocturne.text, fontSize: 17 },
});
