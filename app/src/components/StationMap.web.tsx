// Web/desktop map: Leaflet + OpenStreetMap tiles (react-native-maps has no web support).
import './leaflet.css';
import L from 'leaflet';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { OSM_ATTRIBUTION, OSM_TILES, SEARCH_PIN_HTML, pillHtml } from './mapPill';
import type { MapPoint, StationMapHandle, StationMapProps } from './StationMap.types';

// iconSize 0: the HTML positions itself (bottom-centre on the coordinate).
const pillIcon = (p: MapPoint, best: boolean, selected: boolean) =>
  L.divIcon({ html: pillHtml(p, best, selected), className: '', iconSize: [0, 0] });

const searchIcon = L.divIcon({ className: '', iconSize: [0, 0], html: SEARCH_PIN_HTML });

/** Exposes the Leaflet map instance to the parent component. */
function MapBridge({ onReady }: { onReady: (m: L.Map) => void }) {
  const map = useMap();
  useEffect(() => onReady(map), [map, onReady]);
  return null;
}

export const StationMap = forwardRef<StationMapHandle, StationMapProps>(function StationMap(
  { initialCenter, userLocation, searchPin, points, bestId, selectedId, onSelect, padding },
  ref,
) {
  const [map, setMap] = useState<L.Map | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      fitTo: (points) => {
        if (!map || points.length === 0) return;
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), {
          paddingTopLeft: [padding.left + 40, padding.top + 40],
          paddingBottomRight: [padding.right + 40, padding.bottom + 40],
          maxZoom: 15,
          animate: true,
        });
      },
      focus: (p) => map?.panTo([p.lat, p.lng], { animate: true }),
    }),
    [map, padding],
  );

  return (
    <MapContainer
      center={[initialCenter.lat, initialCenter.lng]}
      zoom={13}
      zoomControl={false}
      style={{ position: 'absolute', inset: 0, zIndex: 0 }}
    >
      <MapBridge onReady={setMap} />
      <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} maxZoom={19} />
      {userLocation && (
        <CircleMarker
          center={[userLocation.lat, userLocation.lng]}
          radius={8}
          pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }}
        />
      )}
      {searchPin && (
        <Marker position={[searchPin.lat, searchPin.lng]} icon={searchIcon}>
          <Tooltip direction="top" offset={[0, -30]}>{searchPin.label}</Tooltip>
        </Marker>
      )}
      {points.map((s) => (
        <Marker
          key={s.id}
          position={[s.lat, s.lng]}
          icon={pillIcon(s, s.id === bestId, s.id === selectedId)}
          zIndexOffset={s.id === bestId ? 1000 : s.id === selectedId ? 500 : 0}
          eventHandlers={{ click: () => onSelect(s.id) }}
          title={s.title}
        />
      ))}
    </MapContainer>
  );
});
