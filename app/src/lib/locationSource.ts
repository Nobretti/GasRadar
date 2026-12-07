import { requireOptionalNativeModule } from 'expo';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

/**
 * Where positions come from. On Android, `expo-location/next`: it tries Google Play services and
 * falls back to Android's own LocationManager, so phones without Google services (Huawei, Honor)
 * still get GPS. The classic API only knows Google's fused provider and fails there with
 * "LocationServices.API is not available on this device". iOS and web keep the classic API.
 */

export type Fix = { lat: number; lng: number; accuracy: number | null; timestamp: number };
export type Watch = { remove: () => void };

type Next = typeof import('expo-location/next');

/** High accuracy (GPS) with a few seconds between fixes. */
const WATCH_INTERVAL_S = 5;

let nextPromise: Promise<Next | null> | null = null;
/** The new API, when this build has its native module (older Expo Go builds may not). */
function loadNext(): Promise<Next | null> {
  if (Platform.OS !== 'android') return Promise.resolve(null);
  console.warn('[loc] native next module present:', !!requireOptionalNativeModule('LocationModuleNext'));
  nextPromise ??= requireOptionalNativeModule('LocationModuleNext')
    ? import('expo-location/next').then(
        (next) => {
          // Testing only: behave like a phone without Google Play services.
          if (process.env.EXPO_PUBLIC_LOCATION_PROVIDER === 'android') {
            next.Location.setLocationProvider(next.LocationProvider.Android());
          }
          return next;
        },
        (e) => {
          console.warn('[loc] next import failed', e);
          return null;
        },
      )
    : Promise.resolve(null);
  return nextPromise;
}

const fromClassic = (p: Location.LocationObject): Fix => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  accuracy: p.coords.accuracy ?? null,
  timestamp: p.timestamp,
});

const fromNext = (p: import('expo-location/next').Position): Fix => ({
  lat: p.coordinates.latitude,
  lng: p.coordinates.longitude,
  accuracy: p.horizontalAccuracy,
  timestamp: p.timestamp,
});

/** Which backend serves positions, for the diagnostics. */
export async function sourceName(): Promise<string> {
  const next = await loadNext();
  if (!next) return Platform.OS === 'android' ? 'clássico (só Google)' : 'clássico';
  try {
    return next.Location.getSelectedLocationProviderName();
  } catch {
    return 'next';
  }
}

/** The last position the device knows, of any age, without waiting for a new one. */
export async function lastKnown(): Promise<Fix | null> {
  const next = await loadNext();
  if (next) {
    const p = await next.Location.getPosition({ timeout: 0 });
    return p ? fromNext(p) : null;
  }
  const p = await Location.getLastKnownPositionAsync();
  return p ? fromClassic(p) : null;
}

/**
 * A fresh GPS fix, waiting at most `timeoutS`. The new API answers with the last known position
 * when no fix arrives in time: check `timestamp`. Null when there is nothing at all.
 */
export async function currentFix(timeoutS: number): Promise<Fix | null> {
  const next = await loadNext();
  if (next) {
    const p = await next.Location.getPosition({
      profile: next.LocationProfile.OTHER_NAVIGATION,
      timeout: timeoutS,
      maxCachedAge: 10,
    });
    return p ? fromNext(p) : null;
  }
  const p = await Promise.race([
    // No settings dialog: declining Google's "Location accuracy" prompt must not block GPS.
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutS * 1000)),
  ]);
  return fromClassic(p);
}

/**
 * Follow the position. Throws when it cannot start (on Android: location switched off); start
 * again once it is back on.
 */
export async function watch(onFix: (f: Fix) => void, onError: (e: unknown) => void): Promise<Watch> {
  const next = await loadNext();
  if (next) {
    const handle = next.Location.watchPosition({
      profile: next.LocationProfile.OTHER_NAVIGATION,
      onPosition: (p) => onFix(fromNext(p)),
      onError: (e) => onError(new Error(`${e.code}: ${e.message}`)),
    });
    handle.withInterval(WATCH_INTERVAL_S).restart();
    return { remove: () => handle.dispose() };
  }
  return Location.watchPositionAsync(
    // No settings dialog: the watch must register even while location is off.
    { accuracy: Location.Accuracy.High, distanceInterval: 50, timeInterval: 5_000, mayShowUserSettingsDialog: false },
    (p) => onFix(fromClassic(p)),
    onError,
  );
}

/**
 * Ask the user to switch location on (Android). With Google services, an in-app dialog; without
 * them, the system Settings screen. Resolves true when location is on afterwards.
 */
export async function askToEnable(): Promise<boolean> {
  const next = await loadNext();
  if (next) return next.Location.enableLocationServices();
  await Location.enableNetworkProviderAsync();
  return true;
}
