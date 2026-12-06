import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

export type LatLng = { lat: number; lng: number };

type State =
  | { status: 'loading'; coords: LatLng | null }
  | { status: 'ok'; coords: LatLng }
  | { status: 'denied' | 'error'; coords: null };

/** Give up waiting after this long (e.g. a desktop browser prompt left unanswered) and fall back. */
const TIMEOUT_MS = 10_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export function useUserLocation() {
  const [state, setState] = useState<State>({ status: 'loading', coords: null });
  const coordsRef = useRef<LatLng | null>(null);

  const locate = useCallback(async () => {
    setState((s) => ({ status: 'loading', coords: s.coords }));
    const run = async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return 'denied' as const;
      // Fast answer first (not available on every platform), then a fresh fix.
      const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null);
      if (last) {
        coordsRef.current = { lat: last.coords.latitude, lng: last.coords.longitude };
        setState({ status: 'loading', coords: coordsRef.current });
      }
      const cur = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { lat: cur.coords.latitude, lng: cur.coords.longitude };
    };
    try {
      const r = await withTimeout(run(), TIMEOUT_MS);
      if (r === 'denied') {
        setState({ status: 'denied', coords: null });
        return null;
      }
      coordsRef.current = r;
      setState({ status: 'ok', coords: r });
      return r;
    } catch {
      const c = coordsRef.current;
      setState(c ? { status: 'ok', coords: c } : { status: 'error', coords: null });
      return c;
    }
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  return { ...state, locate };
}
