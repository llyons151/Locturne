import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Segmented } from '@/components/segmented';
import { Text } from '@/components/text';
import { useLock } from '@/hooks/use-lock';
import { FEED_SITE_IDS, FEED_SITES, type FeedSiteId } from '@/lib/feeds/sites';
import * as haptic from '@/lib/haptics';
import { Nocturne, Radius, Space, Type } from '@/theme';

import { FeedView } from './feed-view';
import type { BlockKind } from './feed-view-types';

/** Loc, when something is stopped. DRAFT lines (docs/FEEDS_ONLY.md, "Loc's lines"). */
const LINES: Record<FeedSiteId, Record<BlockKind, string[]>> = {
  instagram: {
    short: ['Reels are asleep in here.', 'Nope. Your friends are in the DMs, not in there.', 'That one keeps scrolling. Not in here.'],
    app: ['The app’s asleep. You’re already in.'],
  },
  youtube: {
    short: ['Shorts are asleep in here.', 'That’s a Short. We don’t do those here.', 'Long videos only. You’ll live.'],
    app: ['The app’s asleep. You’re already in.'],
  },
};

/** How long Loc's line stays up after a block. */
const LINE_MS = 2200;

/**
 * Feeds only (docs/FEEDS_ONLY.md): Instagram and YouTube's own websites with Reels, Explore and Shorts
 * taken out, so "I need it for my friends" doesn't have to mean the whole app. Behind `FEEDS_READY`.
 *
 * It sleeps with the apps: the night, a morning not yet proven, and Block now. It's for the day and for
 * used-up limits, never a way round them.
 */
export function FeedsScreen({ site }: { site?: FeedSiteId | null }) {
  const insets = useSafeAreaInsets();
  const lock = useLock();
  const [siteId, setSiteId] = useState<FeedSiteId>(site ?? 'instagram');
  // Each site stays loaded once opened, so switching back keeps your place.
  const [opened, setOpened] = useState<FeedSiteId[]>([site ?? 'instagram']);
  const [line, setLine] = useState<string | null>(null);
  const lineTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lineCount = useRef(0);

  useEffect(() => () => { if (lineTimer.current) clearTimeout(lineTimer.current); }, []);

  const choose = (id: FeedSiteId) => {
    setSiteId(id);
    setOpened((list) => (list.includes(id) ? list : [...list, id]));
  };

  // A link for another site while this screen is open (the Home Screen icon, a tapped notification).
  // Set while rendering, as React suggests for state that follows a prop.
  const [linked, setLinked] = useState(site);
  if (site !== linked) {
    setLinked(site);
    if (site) {
      setSiteId(site);
      setOpened((list) => (list.includes(site) ? list : [...list, site]));
    }
  }

  const onBlocked = (id: FeedSiteId, kind: BlockKind) => {
    haptic.nope();
    const lines = LINES[id][kind];
    setLine(lines[lineCount.current++ % lines.length]);
    if (lineTimer.current) clearTimeout(lineTimer.current);
    lineTimer.current = setTimeout(() => setLine(null), LINE_MS);
  };

  // Only set while a Block now runs; useLock syncs again when it ends.
  const napping = lock.blockNowUntil !== null;
  if (lock.phase === 'night' || lock.phase === 'morning' || napping) {
    return (
      <View style={[styles.root, styles.asleep, { paddingBottom: insets.bottom }]}>
        <Text accessibilityRole="header" style={styles.asleepTitle}>Your feeds are asleep too</Text>
        <Text style={styles.asleepBody}>
          {lock.phase === 'night'
            ? 'They wake up with your apps in the morning.'
            : lock.phase === 'morning'
              ? 'Get up first. They wake up with your apps.'
              : 'They wake up when your block ends.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom }]}>
      {/* Make this site its own Home Screen icon, or the real app's way in (feeds-setup.tsx). */}
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => router.push(`/feeds-setup?site=${siteId}`)}
              accessibilityRole="button"
              accessibilityLabel={`Add ${FEED_SITES[siteId].name} to your Home Screen`}
              hitSlop={10}
            >
              <SymbolView name="plus.app" size={22} tintColor={Nocturne.text} />
            </Pressable>
          ),
        }}
      />
      <View style={styles.switcher}>
        <Segmented
          label="Site"
          value={siteId}
          options={FEED_SITE_IDS.map((id) => ({ value: id, label: FEED_SITES[id].name }))}
          onChange={choose}
        />
      </View>
      <View style={styles.page}>
        {opened.map((id) => {
          const active = id === siteId;
          return (
            <View
              key={id}
              style={[StyleSheet.absoluteFill, !active && styles.hidden]}
              pointerEvents={active ? 'auto' : 'none'}
              accessibilityElementsHidden={!active}
              importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
            >
              <FeedView site={FEED_SITES[id]} active={active} onBlocked={(kind) => onBlocked(id, kind)} />
            </View>
          );
        })}
      </View>
      {line && (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(220)}
          style={[styles.line, { bottom: insets.bottom + Space.xxxl * 2 }]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.lineText}>{line}</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Nocturne.bg },
  switcher: { paddingHorizontal: Space.l, paddingVertical: Space.s },
  page: { flex: 1 },
  hidden: { opacity: 0 },
  asleep: { alignItems: 'center', justifyContent: 'center', padding: Space.xl, gap: Space.s },
  asleepTitle: { ...Type.body, fontWeight: '600', color: Nocturne.text, textAlign: 'center' },
  asleepBody: { ...Type.secondary, color: Nocturne.text2, textAlign: 'center' },
  // Above the sites' own bottom bars, so it never covers a tab someone is reaching for.
  line: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '86%',
    paddingHorizontal: Space.l,
    paddingVertical: Space.m,
    borderRadius: Radius.pill,
    backgroundColor: Nocturne.raised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Nocturne.edge,
  },
  lineText: { ...Type.secondary, color: Nocturne.text, textAlign: 'center' },
});
