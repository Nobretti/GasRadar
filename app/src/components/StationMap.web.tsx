// Web/desktop map: Leaflet + OpenStreetMap tiles (react-native-maps has no web support).
import './leaflet.css';
import L from 'leaflet';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import type { MapPoint, StationMapHandle, StationMapProps } from './StationMap.types';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function pillIcon(p: MapPoint, best: boolean, selected: boolean): L.DivIcon {
  const bg = best ? '#16A34A' : selected ? '#111827' : '#FFFFFF';
  const fg = best || selected ? '#FFFFFF' : '#111827';
  const border = selected ? '#16A34A' : 'rgba(0,0,0,0.15)';
  const price = escapeHtml(p.label);
  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
      <div style="display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:14px;background:${bg};border:1px solid ${border};box-shadow:0 2px 6px rgba(0,0,0,.18);white-space:nowrap;cursor:pointer">
        <span style="width:8px;height:8px;border-radius:4px;background:${p.dotColor}"></span>
        <span style="font-weight:800;font-size:13px;color:${fg};font-variant-numeric:tabular-nums">${price}</span>
      </div>
      <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${bg};margin-top:-1px"></div>
    </div>`;
  // iconSize 0: the HTML positions itself (bottom-centre on the coordinate).
  return L.divIcon({ html, className: '', iconSize: [0, 0] });
}

const searchIcon = L.divIcon({
  className: '',
  iconSize: [0, 0],
  html: '<div style="transform:translate(-50%,-100%);font-size:30px;line-height:30px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.3))">📍</div>',
});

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
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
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
