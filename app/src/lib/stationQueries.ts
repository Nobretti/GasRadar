// Station queries shared by the map screen and the list screen: same keys, so the list
// opens instantly from the cache.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { usePrefs } from '../state/prefs';

type LatLng = { lat: number; lng: number };

export function useFuelStations(center: LatLng | null, enabled: boolean) {
  const prefs = usePrefs();
  return useQuery({
    queryKey: ['cheapest', center?.lat.toFixed(4), center?.lng.toFixed(4), prefs.fuels, prefs.radiusKm, prefs.brands],
    queryFn: ({ signal }) =>
      api.cheapest({ lat: center!.lat, lng: center!.lng, fuels: prefs.fuels, radiusKm: prefs.radiusKm, brands: prefs.brands }, signal),
    enabled: prefs.ready && center != null && enabled,
    placeholderData: keepPreviousData,
  });
}

export function useEvStations(center: LatLng | null, enabled: boolean) {
  const prefs = usePrefs();
  return useQuery({
    queryKey: ['ev', center?.lat.toFixed(4), center?.lng.toFixed(4), prefs.radiusKm, prefs.ev.connectors, prefs.ev.minKw],
    queryFn: ({ signal }) =>
      api.evNearby(
        { lat: center!.lat, lng: center!.lng, radiusKm: prefs.radiusKm, connectors: prefs.ev.connectors, minKw: prefs.ev.minKw },
        signal,
      ),
    enabled: prefs.ready && center != null && enabled,
    placeholderData: keepPreviousData,
  });
}

// A station picked on the list screen, focused by the map when it regains focus.
let pendingFocus: number | null = null;
export const setPendingFocus = (id: number) => {
  pendingFocus = id;
};
export const takePendingFocus = (): number | null => {
  const id = pendingFocus;
  pendingFocus = null;
  return id;
};
