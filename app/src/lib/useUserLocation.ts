import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

export type LatLng = { lat: number; lng: number };

type Status = 'loading' | 'ok' | 'denied' | 'error';
/**
 * ok: live GPS fix. error: location is off or unavailable; `coords` keeps the last known
 * position, if any. denied: no permission.
 */
type State =
  | { status: 'loading'; coords: LatLng | null }
  | { status: 'ok'; coords: LatLng }
  | { status: 'error'; coords: LatLng | null }
  | { status: 'denied'; coords: null };

/** Give up waiting for one fix after this long (also: a browser prompt left unanswered). */
const TIMEOUT_MS = 12_000;
/** Only publish a new position (and so re-query stations) after moving at least this far. */
const MIN_MOVE_M = 150;
/** While location is unavailable, check this often whether it was switched back on. */
const RECOVER_POLL_MS = 3_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

function distanceM(a: LatLng, b: LatLng) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const servicesOn = () =>
  Platform.OS === 'web' ? Promise.resolve(true) : Location.hasServicesEnabledAsync().catch(() => false);

/**
 * The user's position, kept up to date:
 * - Once permission is granted, a position watch runs for as long as the app is in the foreground.
 *   It stays registered while location is switched off, so fixes resume by themselves when it is
 *   switched back on. A poll catches the same moment as a backup.
 * - The first fix after location comes back flips status from 'error' to 'ok', which lets the
 *   screen recenter. After that, a new position is published once the user moved ≥ MIN_MOVE_M.
 * - Permission granted later in Settings is picked up when the app returns to the foreground.
 * `fixId` changes only on an explicit locate() (the locate-me button).
 */
export function useUserLocation() {
  const [state, setState] = useState<State>({ status: 'loading', coords: null });
  const [fixId, setFixId] = useState(0);
  const coordsRef = useRef<LatLng | null>(null);
  const statusRef = useRef<Status>('loading');
  const watchRef = useRef<Location.LocationSubscription | null>(null);
  const startingRef = useRef(false);
  const busyRef = useRef(false);
  /** Mounted and in the foreground: a watch that finishes starting after this turned false is dropped. */
  const activeRef = useRef(true);

  const publish = useCallback((s: State) => {
    statusRef.current = s.status;
    if (s.coords) coordsRef.current = s.coords;
    setState(s);
  }, []);

  const onFix = useCallback(
    (c: LatLng) => {
      const prev = coordsRef.current;
      if (statusRef.current !== 'ok' || !prev || distanceM(prev, c) >= MIN_MOVE_M) publish({ status: 'ok', coords: c });
    },
    [publish],
  );

  /** Location switched off or no fix possible: keep the last position, flag it as not live. */
  const markUnavailable = useCallback(() => {
    if (statusRef.current === 'denied' || statusRef.current === 'error') return;
    publish({ status: 'error', coords: coordsRef.current });
  }, [publish]);

  const stopWatch = useCallback(() => {
    watchRef.current?.remove();
    watchRef.current = null;
  }, []);

  const startWatch = useCallback(async () => {
    if (watchRef.current || startingRef.current) return;
    startingRef.current = true;
    try {
      const sub = await Location.watchPositionAsync(
        // No settings dialog here: the watch must register even while location is off.
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 10_000, mayShowUserSettingsDialog: false },
        (pos) => onFix({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        // Location went away (switched off): keep the watch, updates resume when it is back on.
        () => markUnavailable(),
      );
      if (activeRef.current) watchRef.current = sub;
      else sub.remove();
    } catch {
      // Not allowed or not supported: acquire() reports the state; the next locate retries.
    } finally {
      startingRef.current = false;
    }
  }, [onFix, markUnavailable]);

  /** Get a fresh fix. `silent`: no permission prompt, no "turn on location" dialog. */
  const acquire = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (busyRef.current) return coordsRef.current;
      busyRef.current = true;
      const silent = !!opts?.silent;
      try {
        const ask = silent ? Location.getForegroundPermissionsAsync() : Location.requestForegroundPermissionsAsync();
        // A browser prompt can stay unanswered forever; native prompts always answer.
        const { status } = await (Platform.OS === 'web' ? withTimeout(ask, TIMEOUT_MS) : ask);
        if (status !== 'granted') {
          stopWatch();
          if (statusRef.current !== 'denied') publish({ status: 'denied', coords: null });
          return null;
        }
        void startWatch();

        if (!(await servicesOn())) {
          if (silent || Platform.OS !== 'android') {
            markUnavailable();
            return coordsRef.current;
          }
          // Explicit request on Android: show the system "turn on location" dialog.
          try {
            await Location.enableNetworkProviderAsync();
          } catch {
            markUnavailable();
            return coordsRef.current;
          }
        }

        // Fast answer first (not available on every platform), then a fresh fix.
        if (statusRef.current !== 'ok') {
          const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
          // Re-read: the watch may have delivered a fix meanwhile (TS can't see that).
          if (last && (statusRef.current as Status) !== 'ok') {
            coordsRef.current = { lat: last.coords.latitude, lng: last.coords.longitude };
            if (!silent) setState({ status: 'loading', coords: coordsRef.current });
          }
        }
        const cur = await withTimeout(
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: !silent }),
          TIMEOUT_MS,
        );
        const c = { lat: cur.coords.latitude, lng: cur.coords.longitude };
        publish({ status: 'ok', coords: c });
        if (!silent) setFixId((n) => n + 1);
        return c;
      } catch {
        // No fix in time. If the watch already delivered one, that stands.
        if (statusRef.current !== 'ok') markUnavailable();
        return coordsRef.current;
      } finally {
        busyRef.current = false;
      }
    },
    [publish, startWatch, stopWatch, markUnavailable],
  );

  /** Locate-me: show the loading state, then get a fresh fix (and recenter: fixId changes). */
  const locate = useCallback(() => {
    if (!busyRef.current && statusRef.current !== 'ok') {
      statusRef.current = 'loading';
      setState((s) => ({ status: 'loading', coords: s.coords }));
    }
    return acquire();
  }, [acquire]);

  // First fix on mount (state already starts as 'loading'); stop watching on unmount.
  useEffect(() => {
    activeRef.current = true;
    // Async kick-off: every state update happens once the location APIs answer.
    void Promise.resolve().then(() => acquire());
    return () => {
      activeRef.current = false;
      stopWatch();
    };
  }, [acquire, stopWatch]);

  // Back in the foreground (e.g. after enabling location in Settings): restart the watch and
  // refresh silently. In the background: stop watching to save battery.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        activeRef.current = true;
        void acquire({ silent: true });
      } else if (s === 'background') {
        activeRef.current = false;
        stopWatch();
      }
    });
    return () => sub.remove();
  }, [acquire, stopWatch]);

  // Location unavailable: as soon as it is switched on (e.g. from the quick-settings tile, which
  // doesn't background the app), get a fix right away instead of waiting for the watch.
  const unavailable = state.status === 'error';
  useEffect(() => {
    if (!unavailable || Platform.OS === 'web') return;
    let wasOn: boolean | null = null;
    const id = setInterval(async () => {
      const on = await servicesOn();
      if (on && wasOn !== true) void acquire({ silent: true });
      wasOn = on;
    }, RECOVER_POLL_MS);
    return () => clearInterval(id);
  }, [unavailable, acquire]);

  return { ...state, fixId, locate };
}
