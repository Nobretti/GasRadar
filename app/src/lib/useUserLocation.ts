import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { askToEnable, currentFix, lastKnown, watch, type Fix } from './locationSource';

export type LatLng = { lat: number; lng: number };

type Status = 'loading' | 'ok' | 'searching' | 'denied' | 'error';
/**
 * ok: live fix. searching: location is on but no fix yet (indoors, weak signal); `coords` is the
 * last known position, if any. error: location is switched off; `coords` as for searching.
 * denied: no permission.
 */
type State =
  | { status: 'loading'; coords: LatLng | null }
  | { status: 'ok'; coords: LatLng }
  | { status: 'searching' | 'error'; coords: LatLng | null }
  | { status: 'denied'; coords: null };

/** Wait this long for one fresh fix before falling back to the last known position. */
const FIX_TIMEOUT_S = 15;
/** A position younger than this counts as a live fix. */
const FRESH_MS = 60_000;
/** A browser permission prompt left unanswered. */
const PROMPT_TIMEOUT_MS = 10_000;
/** Only publish a new position (and so re-query stations) after moving at least this far. */
const MIN_MOVE_M = 150;
/** While location is off, check this often whether it was switched back on. */
const RECOVER_POLL_MS = 3_000;
/** While location is on but there is no fix yet, ask again this often (the watch may beat it). */
const SEARCH_RETRY_MS = 20_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export function distanceM(a: LatLng, b: LatLng) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const servicesOn = () =>
  Platform.OS === 'web' ? Promise.resolve(true) : Location.hasServicesEnabledAsync().catch(() => false);

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

const toLatLng = (f: Fix): LatLng => ({ lat: f.lat, lng: f.lng });

/**
 * The user's position, kept up to date:
 * - Once permission is granted, a position watch runs while the app is in the foreground. It stays
 *   registered while location is off or without signal, so fixes arrive by themselves later.
 * - No fix in time with location on → 'searching' with the last known position; switched off →
 *   'error'. The first live fix flips status to 'ok', which lets the screen recenter.
 * - Android's "turn on location" dialog is shown only when location is fully off and the user
 *   asked (first open, locate-me button). Declining Google's "Location accuracy" dialog never
 *   blocks GPS: no request here asks for it.
 * - Permission granted later in Settings is picked up when the app returns to the foreground.
 * `fixId` changes only on an explicit locate() (the locate-me button).
 */
export function useUserLocation() {
  const [state, setState] = useState<State>({ status: 'loading', coords: null });
  const [fixId, setFixId] = useState(0);
  const coordsRef = useRef<LatLng | null>(null);
  const statusRef = useRef<Status>('loading');
  const watchRef = useRef<{ remove: () => void } | null>(null);
  const startingRef = useRef(false);
  const busyRef = useRef(false);
  /** Mounted and in the foreground: a watch that finishes starting after this turned false is dropped. */
  const activeRef = useRef(true);
  /** Recent failures, newest last: shown by the location diagnostics. */
  const errorsRef = useRef<string[]>([]);
  const note = useCallback((step: string, e: unknown) => {
    const at = new Date().toTimeString().slice(0, 8);
    errorsRef.current = [...errorsRef.current.slice(-5), `${at} ${step}: ${errText(e)}`];
  }, []);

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

  /** No live fix: keep the last position, and say whether location is off or just without signal. */
  const markNoFix = useCallback(
    (reason: 'searching' | 'error') => {
      if (statusRef.current === 'denied' || statusRef.current === 'ok') return;
      publish({ status: reason, coords: coordsRef.current });
    },
    [publish],
  );

  const stopWatch = useCallback(() => {
    watchRef.current?.remove();
    watchRef.current = null;
  }, []);

  const startWatch = useCallback(async () => {
    if (watchRef.current || startingRef.current) return;
    startingRef.current = true;
    try {
      // GPS accuracy (see locationSource): works with and without Google Play services.
      const sub = await watch(
        (f) => onFix(toLatLng(f)),
        // Location went away: keep the watch, updates resume when it is back.
        (err) => {
          note('watch', err);
          if (statusRef.current === 'ok') publish({ status: 'searching', coords: coordsRef.current });
        },
      );
      if (activeRef.current) watchRef.current = sub;
      else sub.remove();
    } catch (e) {
      note('watch start', e);
      // Location off, not allowed or not supported: acquire() reports the state and starts the
      // watch again on its next run.
    } finally {
      startingRef.current = false;
    }
  }, [onFix, publish, note]);

  /** Get a fresh fix. `silent`: no permission prompt, no "turn on location" dialog. */
  const acquire = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (busyRef.current) return coordsRef.current;
      busyRef.current = true;
      const silent = !!opts?.silent;
      try {
        const ask = silent ? Location.getForegroundPermissionsAsync() : Location.requestForegroundPermissionsAsync();
        const { status } = await (Platform.OS === 'web' ? withTimeout(ask, PROMPT_TIMEOUT_MS) : ask);
        if (status !== 'granted') {
          note('permission', status);
          stopWatch();
          if (statusRef.current !== 'denied') publish({ status: 'denied', coords: null });
          return null;
        }
        if (!(await servicesOn())) {
          let turnedOn = false;
          if (!silent && Platform.OS === 'android') {
            // Explicit request on Android: the "turn on location" dialog (or Settings without
            // Google services).
            turnedOn = await askToEnable().then(
              (on) => on,
              (e) => {
                note('turn on location', e);
                return false;
              },
            );
          }
          if (!turnedOn) {
            if (!coordsRef.current) {
              const any = await lastKnown().catch(() => null);
              if (any) coordsRef.current = toLatLng(any);
            }
            markNoFix('error');
            return coordsRef.current;
          }
        }

        void startWatch();

        // Something to show at once while the fresh fix comes in.
        if (statusRef.current !== 'ok' && !coordsRef.current) {
          const last = await lastKnown().catch(() => null);
          if (last && (statusRef.current as Status) !== 'ok') {
            coordsRef.current = toLatLng(last);
            if (!silent) setState({ status: 'loading', coords: coordsRef.current });
          }
        }
        try {
          // The native side has its own timeout; this one only guards against a call that never answers.
          const cur = await withTimeout(currentFix(FIX_TIMEOUT_S), (FIX_TIMEOUT_S + 5) * 1000);
          if (!cur || Date.now() - cur.timestamp > FRESH_MS) {
            if (cur && !coordsRef.current) coordsRef.current = toLatLng(cur);
            throw new Error(cur ? 'sem posição nova (só a última conhecida)' : 'sem posição');
          }
          const c = toLatLng(cur);
          publish({ status: 'ok', coords: c });
          if (!silent) setFixId((n) => n + 1);
          return c;
        } catch (e) {
          note('current position', e);
          // Location is on but no fix in time (indoors, cold GPS): show the last known position
          // and keep waiting; the watch delivers the first fix when it comes.
          if ((statusRef.current as Status) !== 'ok') markNoFix('searching');
          return coordsRef.current;
        }
      } catch (e) {
        note('locate', e);
        if (statusRef.current !== 'ok') markNoFix('error');
        return coordsRef.current;
      } finally {
        busyRef.current = false;
      }
    },
    [publish, startWatch, stopWatch, markNoFix, note],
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

  // Location off: as soon as it is switched on (e.g. from the quick-settings tile, which doesn't
  // background the app), get a fix right away. Location on without a fix: ask again now and then.
  const status = state.status;
  useEffect(() => {
    if (Platform.OS === 'web' || (status !== 'error' && status !== 'searching')) return;
    if (status === 'searching') {
      const id = setInterval(() => void acquire({ silent: true }), SEARCH_RETRY_MS);
      return () => clearInterval(id);
    }
    let wasOn: boolean | null = null;
    const id = setInterval(async () => {
      const on = await servicesOn();
      if (on && wasOn !== true) void acquire({ silent: true });
      wasOn = on;
    }, RECOVER_POLL_MS);
    return () => clearInterval(id);
  }, [status, acquire]);

  /** A snapshot for the diagnostics screen (stable function: reads the refs when called). */
  const diagnosticsState = useCallback(
    () => ({ status: statusRef.current, watching: watchRef.current != null, errors: errorsRef.current }),
    [],
  );

  return { ...state, fixId, locate, diagnosticsState };
}
