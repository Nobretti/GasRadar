import Constants from 'expo-constants';

/**
 * API base URL. Set EXPO_PUBLIC_API_URL for builds. In development, fall back to the
 * machine running the Expo dev server (works from Expo Go on a phone on the same Wi-Fi).
 */
function resolveApiUrl(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:3100`;
}

export const API_URL = resolveApiUrl();

/** Fallback when location permission is denied: Lisboa, Praça do Comércio. */
export const DEFAULT_ORIGIN = { lat: 38.7077, lng: -9.1365 };
