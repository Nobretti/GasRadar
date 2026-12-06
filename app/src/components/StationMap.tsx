// iOS map: react-native-maps with Apple Maps (no API key). Android uses StationMap.android.tsx
// (Leaflet in a WebView, so no Google Maps key); the web uses StationMap.web.tsx.
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { PriceMarker } from './PriceMarker';
import type { StationMapHandle, StationMapProps } from './StationMap.types';

export const StationMap = forwardRef<StationMapHandle, StationMapProps>(function StationMap(
  { initialCenter, searchPin, points, bestId, selectedId, onSelect, padding },
  ref,
) {
  const map = useRef<MapView>(null);

  useImperativeHandle(ref, () => ({
    fitTo: (points) =>
      map.current?.fitToCoordinates(
        points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
        { edgePadding: { top: padding.top + 20, bottom: padding.bottom + 30, left: padding.left + 50, right: padding.right + 50 }, animated: true },
      ),
    focus: (p) => map.current?.animateCamera({ center: { latitude: p.lat, longitude: p.lng } }, { duration: 400 }),
  }));

  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      showsUserLocation
      showsMyLocationButton={false}
      toolbarEnabled={false}
      initialRegion={{ latitude: initialCenter.lat, longitude: initialCenter.lng, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
      mapPadding={{ top: 0, right: 0, bottom: Math.max(0, padding.bottom - 20), left: padding.left }}
    >
      {searchPin && (
        <Marker coordinate={{ latitude: searchPin.lat, longitude: searchPin.lng }} title={searchPin.label} pinColor="#2563EB" />
      )}
      {points.map((p) => (
        <PriceMarker key={p.id} point={p} best={p.id === bestId} selected={p.id === selectedId} onPress={onSelect} />
      ))}
    </MapView>
  );
});
