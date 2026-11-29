import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { Text } from '@/components/text';
import { pageScript, type PageMessage } from '@/lib/feeds/page-script';
import { judgeUrl } from '@/lib/feeds/sites';
import * as haptic from '@/lib/haptics';
import { Nocturne, Radius, Space, Type } from '@/theme';

import type { FeedViewProps } from './feed-view-types';

/**
 * Safari's own name for itself on iPhone. WKWebView's default leaves "Safari" off, and Instagram then
 * pushes "Open in the app" and hides parts of the site.
 */
const SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/**
 * Every address goes through `onShouldStart`. The library's default (web addresses only) opens
 * anything else itself without asking, so `instagram://` would have launched the real app.
 */
const EVERY_ORIGIN = ['*'];

/** Stops every video and sound on the page (a site switched away from keeps running otherwise). */
const PAUSE_MEDIA = `document.querySelectorAll('video, audio').forEach(function (m) { try { m.pause(); } catch (e) {} }); true;`;

/**
 * One site in a web view (docs/FEEDS_ONLY.md). Logins live in WebKit's own store, so they last between
 * opens like Safari's. Full page loads are judged here (`judgeUrl`); the site's in-page route changes by
 * the page script, which reports blocks through `onMessage`.
 */
export function FeedView({ site, active, onBlocked }: FeedViewProps) {
  const script = useMemo(() => pageScript(site), [site]);
  const view = useRef<WebView>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!active) view.current?.injectJavaScript(PAUSE_MEDIA);
  }, [active]);

  const onShouldStart = (request: ShouldStartLoadRequest) => {
    // Frames inside the page (login checks, embeds) are the page's business, unless one tries to
    // hand off to the app.
    const verdict = judgeUrl(site, request.url);
    if (request.isTopFrame === false) return verdict !== 'app';
    if (verdict === 'stay') return true;
    if (verdict === 'block') onBlocked('short');
    else if (verdict === 'app') onBlocked('app');
    else Linking.openURL(request.url).catch(() => {});
    return false;
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let message: PageMessage | null = null;
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message?.type === 'blocked') onBlocked('short');
  };

  const retry = () => {
    haptic.tap();
    setFailed(false);
    view.current?.reload();
  };

  return (
    <View style={styles.root}>
      <WebView
        ref={view}
        source={{ uri: site.home }}
        style={styles.web}
        originWhitelist={EVERY_ORIGIN}
        userAgent={SAFARI_UA}
        injectedJavaScriptBeforeContentLoaded={script}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly
        onShouldStartLoadWithRequest={onShouldStart}
        onMessage={onMessage}
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        pullToRefreshEnabled
        sharedCookiesEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={styles.cover}>
            <ActivityIndicator color={Nocturne.text2} />
          </View>
        )}
        // Our own page instead of the library's error dump. preventDefault keeps its view out.
        onError={(event) => {
          event.preventDefault();
          setFailed(true);
        }}
        // iOS can end a page's process under memory pressure, leaving a blank page: load it again.
        onContentProcessDidTerminate={() => view.current?.reload()}
        containerStyle={styles.container}
      />
      {failed && (
        <View style={styles.cover}>
          <Text style={styles.title}>{site.name} didn’t load</Text>
          <Text style={styles.body}>Check your connection and try again.</Text>
          <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  web: { flex: 1, backgroundColor: 'transparent' },
  // The sites' own dark pages draw over this once they load.
  container: { backgroundColor: Nocturne.bg },
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Space.xl,
    gap: Space.s,
    backgroundColor: Nocturne.bg,
  },
  title: { ...Type.body, fontWeight: '600', color: Nocturne.text, textAlign: 'center' },
  body: { ...Type.secondary, color: Nocturne.text2, textAlign: 'center' },
  button: { marginTop: Space.m, paddingHorizontal: Space.xl, paddingVertical: Space.m, borderRadius: Radius.pill, backgroundColor: Nocturne.cta },
  buttonText: { ...Type.body, fontWeight: '600', color: Nocturne.onCta },
});
