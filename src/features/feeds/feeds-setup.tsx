import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, TextButton } from '@/components/buttons';
import { Text } from '@/components/text';
import { FEED_APPS, FEED_SITES, feedLink } from '@/lib/feeds/entry';
import type { FeedSiteId } from '@/lib/feeds/sites';
import * as haptic from '@/lib/haptics';
import { Nocturne, Radius, Space, Type } from '@/theme';

/**
 * Feeds setup for one site (docs/FEEDS_ONLY.md, "Ways in", user 2026-11-29): make it its own icon on
 * the Home Screen, and send the real app here when it's opened. iOS doesn't let an app add either
 * itself, so both go through Shortcuts with the site's link (`feedLink`). DRAFT words.
 */
export function FeedsSetup({ site }: { site: FeedSiteId }) {
  const insets = useSafeAreaInsets();
  const [copied, setCopied] = useState(false);
  const name = FEED_SITES[site].name;
  const link = feedLink(site);

  const copy = async () => {
    await Clipboard.setStringAsync(link);
    haptic.tap();
    setCopied(true);
  };
  const openShortcuts = () => {
    Linking.openURL('shortcuts://').catch(() => {});
  };

  return (
    <ScrollView contentContainerStyle={[styles.root, { paddingBottom: insets.bottom + Space.xxl }]}>
      <Text accessibilityRole="header" style={styles.title}>{FEED_APPS[site].without}</Text>
      <Text style={styles.lead}>Make it its own app. iOS only lets you add these yourself, in Shortcuts. It takes a minute.</Text>

      <View style={styles.link}>
        <Text style={styles.linkText} selectable>{link}</Text>
      </View>
      <PrimaryButton label={copied ? 'Copied' : 'Copy the link'} icon={copied ? 'checkmark' : 'doc.on.doc'} onPress={copy} />
      <TextButton label="Open Shortcuts" onPress={openShortcuts} />

      <Steps
        heading="Put it on your Home Screen"
        steps={[
          'In Shortcuts, tap + and add the “Open URLs” action.',
          'Tap URL and paste the link.',
          `Tap the name at the top. Call it ${name} and pick an icon.`,
          'Tap Share, then Add to Home Screen.',
        ]}
      />
      <Steps
        heading={`Open this instead of the real ${name}`}
        steps={[
          'In Shortcuts, go to Automation and tap +.',
          `Pick App, choose ${name}, and leave Is Opened ticked.`,
          'Pick Run Immediately, then Next.',
          'Tap New Blank Automation, add “Open URLs” and paste the same link.',
        ]}
        note={`Now opening ${name} lands here. To use the real app again, turn the automation off in Shortcuts.`}
      />
    </ScrollView>
  );
}

function Steps({ heading, steps, note }: { heading: string; steps: string[]; note?: string }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{heading}</Text>
      <View style={styles.card}>
        {steps.map((step, i) => (
          <View key={step} style={[styles.step, i > 0 && styles.stepRule]}>
            <Text style={styles.stepNumber}>{i + 1}</Text>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: Space.xl, gap: Space.m },
  title: { ...Type.title, color: Nocturne.text, textAlign: 'center', marginTop: Space.s },
  lead: { ...Type.secondary, color: Nocturne.text2, textAlign: 'center', marginBottom: Space.s },
  link: {
    alignSelf: 'center',
    paddingHorizontal: Space.l,
    paddingVertical: Space.s,
    borderRadius: Radius.pill,
    backgroundColor: Nocturne.raised,
  },
  linkText: { ...Type.caption, color: Nocturne.text2 },
  section: { gap: Space.s, marginTop: Space.l },
  heading: { ...Type.body, fontWeight: '600', color: Nocturne.text, textAlign: 'center' },
  card: { borderRadius: Radius.card, backgroundColor: Nocturne.raised, paddingHorizontal: Space.l },
  step: { flexDirection: 'row', gap: Space.m, paddingVertical: Space.m },
  stepRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Nocturne.edge },
  stepNumber: { ...Type.secondary, color: Nocturne.text2, fontWeight: '600', width: 16 },
  stepText: { ...Type.secondary, color: Nocturne.text, flex: 1 },
  note: { ...Type.caption, color: Nocturne.text2, textAlign: 'center' },
});
