// Android map: Leaflet + OpenStreetMap in a WebView (see leafletPage.ts). Google Maps on Android
// needs an API key with a billing account; this needs neither and keeps the APK small.
// iOS keeps the native map (StationMap.tsx, Apple Maps, no key); web uses StationMap.web.tsx.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { buildMapHtml, type MapCommand, type MapEvent } from './leafletPage';
import { pillHtml } from './mapPill';
import type { StationMapHandle, StationMapProps } from './StationMap.types';

export const StationMap = forwardRef<StationMapHandle, StationMapProps>(function StationMap(
  { initialCenter, userLocation, searchPin, points, bestId, selectedId, onSelect, padding },
  ref,
) {
  // <object>: the library's typings default the generic to `undefined`, which collapses the props to `never`.
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  // The page is built once; later changes go in as commands (rebuilding would reset the map).
  const [html] = useState(() => buildMapHtml(initialCenter));

  const send = useCallback((cmd: MapCommand) => {
    web.current?.injectJavaScript(`window.gr && window.gr.handle(${JSON.stringify(cmd)}); true;`);
  }, []);

  // Fit/focus requested before the page finished loading run once it is ready.
  const pending = useRef<MapCommand[]>([]);
  const command = useCallback(
    (cmd: MapCommand) => {
      if (ready) send(cmd);
      else pending.current.push(cmd);
    },
    [ready, send],
  );

  useImperativeHandle(
    ref,
    () => ({
      fitTo: (pts) => command({ type: 'fit', points: pts.map((p) => ({ lat: p.lat, lng: p.lng })), padding }),
      focus: (p) => command({ type: 'focus', at: { lat: p.lat, lng: p.lng } }),
    }),
    [command, padding],
  );

  const pins = useMemo(
    () =>
      points.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        title: p.title,
        html: pillHtml(p, p.id === bestId, p.id === selectedId),
        z: p.id === bestId ? 1000 : p.id === selectedId ? 500 : 0,
      })),
    [points, bestId, selectedId],
  );

  // Keep the page in sync with props.
  useEffect(() => {
    if (ready) send({ type: 'points', points: pins });
  }, [ready, pins, send]);
  useEffect(() => {
    if (ready) send({ type: 'user', at: userLocation });
  }, [ready, userLocation, send]);
  useEffect(() => {
    if (ready) send({ type: 'search', at: searchPin });
  }, [ready, searchPin, send]);
  useEffect(() => {
    if (ready) send({ type: 'padding', padding });
  }, [ready, padding, send]);
  useEffect(() => {
    if (!ready) return;
    pending.current.forEach(send);
    pending.current = [];
  }, [ready, send]);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: MapEvent;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'ready') setReady(true);
    else if (msg.type === 'select') onSelect(msg.id);
  };

  return (
    <WebView<object>
      ref={web}
      style={StyleSheet.absoluteFill}
      originWhitelist={['*']}
      source={{ html }}
      onMessage={onMessage}
      // A reload (e.g. the WebView process restarted) starts a fresh page: resend everything.
      onLoadStart={() => setReady(false)}
      // Identifies the app to the OpenStreetMap tile servers (their usage policy asks for it).
      applicationNameForUserAgent="GasRadar/1.0"
      setSupportMultipleWindows={false}
      setBuiltInZoomControls={false}
      overScrollMode="never"
      javaScriptEnabled
      domStorageEnabled
      cacheEnabled
    />
  );
});
