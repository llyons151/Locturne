import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { Nocturne, Space, Type } from '@/theme';

import type { FeedViewProps } from './feed-view-types';

/**
 * The web preview's stand-in. Instagram and YouTube refuse to load inside another site's frame, so
 * the real browser (feed-view.ios.tsx) only runs on the phone. The rules it uses are tested in
 * src/lib/feeds/sites.test.ts.
 */
export function FeedView({ site }: FeedViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>{site.name} opens on iPhone</Text>
      <Text style={styles.body}>The browser only runs in an iOS build. Here you can check the screen around it.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.xl, gap: Space.s },
  title: { ...Type.body, fontWeight: '600', color: Nocturne.text, textAlign: 'center' },
  body: { ...Type.secondary, color: Nocturne.text2, textAlign: 'center' },
});
