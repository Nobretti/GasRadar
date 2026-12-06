import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

export type LatLng = { lat: number; lng: number };

type Status = 'loading' | 'ok' | 'denied' | 'error';
type State =
  | { status: 'loading'; coords: LatLng | null }
  | { status: 'ok'; coords: LatLng }
  | { status: 'denied' | 'error'; coords: null };

/** Give up waiting after this long (e.g. a desktop browser prompt left unanswered) and fall back. */
const TIMEOUT_MS = 10_000;
/** Only publish a new position (and so re-query stations) after moving at least this far. */
const MIN_MOVE_M = 150;
/** While GPS is unavailable, check this often whether it came back on. */
const RECOVER_POLL_MS = 4_000;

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

/**
 * The user's position, kept up to date:
 * - after the first fix it keeps watching, and publishes a new position once the user moved ≥ MIN_MOVE_M;
 * - if location is off or not allowed, it retries by itself when the app returns to the foreground
 *   and, while GPS is off, polls until it is switched on.
 * `fixId` changes only on an explicit locate() (the locate-me button), so the screen can tell
 * "recenter on me" apart from passive movement.
 */
export function useUserLocation() {
  const [state, setState] = useState<State>({ status: 'loading', coords: null });
  const [fixId, setFixId] = useState(0);
  const coordsRef = useRef<LatLng | null>(null);
  const statusRef = useRef<Status>('loading');
  const watchRef = useRef<Location.LocationSubscription | null>(null);
  const busyRef = useRef(false);
  const [watching, setWatching] = useState(false);

  const publish = useCallback((s: State) => {
    statusRef.current = s.status;
    if (s.coords) coordsRef.current = s.coords;
    setState(s);
  }, []);

  const stopWatch = useCallback(() => {
    watchRef.current?.remove();
    watchRef.current = null;
    setWatching(false);
  }, []);

  const startWatch = useCallback(async () => {
    if (watchRef.current) return;
    try {
      watchRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 10_000 },
        (pos) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          const prev = coordsRef.current;
          if (statusRef.current !== 'ok' || !prev || distanceM(prev, next) >= MIN_MOVE_M) {
            publish({ status: 'ok', coords: next });
          }
        },
        // GPS lost mid-session (e.g. switched off): keep the last position, restart on next locate.
        () => stopWatch(),
      );
      setWatching(true);
    } catch {
      watchRef.current = null;
    }
  }, [publish, stopWatch]);

  /** Get a fresh fix. `silent`: no permission prompt, no state change unless the outcome changed. */
  const acquire = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (busyRef.current) return coordsRef.current;
      busyRef.current = true;
      const run = async () => {
        const { status } = opts?.silent
          ? await Location.getForegroundPermissionsAsync()
          : await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return 'denied' as const;
        // Fast answer first (not available on every platform), then a fresh fix.
        const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
        if (last && !opts?.silent) {
          coordsRef.current = { lat: last.coords.latitude, lng: last.coords.longitude };
          setState({ status: 'loading', coords: coordsRef.current });
        }
        const cur = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        return { lat: cur.coords.latitude, lng: cur.coords.longitude };
      };
      try {
        const r = await withTimeout(run(), TIMEOUT_MS);
        if (r === 'denied') {
          stopWatch();
          if (!opts?.silent || statusRef.current !== 'denied') publish({ status: 'denied', coords: null });
          return null;
        }
        publish({ status: 'ok', coords: r });
        if (!opts?.silent) setFixId((n) => n + 1);
        startWatch();
        return r;
      } catch {
        const c = coordsRef.current;
        if (c) {
          publish({ status: 'ok', coords: c });
        } else if (!opts?.silent || statusRef.current !== 'error') {
          publish({ status: 'error', coords: null });
        }
        return c;
      } finally {
        busyRef.current = false;
      }
    },
    [publish, startWatch, stopWatch],
  );

  /** Locate-me: show the loading state, then get a fresh fix (and recenter: fixId changes). */
  const locate = useCallback(
    (opts?: { silent?: boolean }) => {
      if (!opts?.silent && !busyRef.current) {
        statusRef.current = 'loading';
        setState((s) => ({ status: 'loading', coords: s.coords }));
      }
      return acquire(opts);
    },
    [acquire],
  );

  // First fix on mount (state already starts as 'loading'); stop watching on unmount.
  useEffect(() => {
    // Async kick-off: every state update happens once the location APIs answer.
    void Promise.resolve().then(() => acquire());
    return stopWatch;
  }, [acquire, stopWatch]);

  // Back in the foreground (e.g. after enabling location in Settings): refresh silently.
  // In the background: stop watching to save battery.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') locate({ silent: true });
      else if (Platform.OS !== 'web') stopWatch();
    });
    return () => sub.remove();
  }, [locate, stopWatch]);

  // GPS off (at start, or the watch died mid-session): poll until it is back on, then get a fix.
  const needsRecovery = state.status === 'error' || (state.status === 'ok' && !watching);
  useEffect(() => {
    if (!needsRecovery || Platform.OS === 'web') return;
    const id = setInterval(async () => {
      const on = await Location.hasServicesEnabledAsync().catch(() => false);
      if (on) locate({ silent: true });
    }, RECOVER_POLL_MS);
    return () => clearInterval(id);
  }, [needsRecovery, locate]);

  return { ...state, fixId, locate };
}
