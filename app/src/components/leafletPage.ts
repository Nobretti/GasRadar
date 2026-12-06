// The HTML page behind the Android map (StationMap.android.tsx): Leaflet + OpenStreetMap tiles
// in a WebView, so Android needs no Google Maps key. React Native drives it with
// window.gr.handle(<command>) and it answers through window.ReactNativeWebView.postMessage.
import type { LatLng, Padding } from './StationMap.types';
import { OSM_ATTRIBUTION, OSM_TILES, SEARCH_PIN_HTML } from './mapPill';

/** Commands sent into the page. */
export type MapCommand =
  | { type: 'points'; points: { id: number; lat: number; lng: number; html: string; z: number; title: string }[] }
  | { type: 'user'; at: LatLng | null }
  | { type: 'search'; at: (LatLng & { label: string }) | null }
  | { type: 'padding'; padding: Padding }
  | { type: 'fit'; points: LatLng[]; padding: Padding }
  | { type: 'focus'; at: LatLng };

/** Messages coming out of the page. */
export type MapEvent = { type: 'ready' } | { type: 'select'; id: number };

// Leaflet 1.9.4 (same version as the web build), pinned with Subresource Integrity.
const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_CSS_SRI = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
const LEAFLET_JS_SRI = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';

export function buildMapHtml(center: LatLng): string {
  // JSON.stringify output is safe to embed in a <script> once "<" is escaped.
  const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="${LEAFLET_CSS}" integrity="${LEAFLET_CSS_SRI}" crossorigin="">
<style>
  html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: #E5E7EB; }
  .leaflet-container { font-family: system-ui, -apple-system, Roboto, sans-serif; }
  .leaflet-control-attribution { font-size: 10px; }
</style>
</head><body>
<div id="map"></div>
<script src="${LEAFLET_JS}" integrity="${LEAFLET_JS_SRI}" crossorigin=""></script>
<script>
(function () {
  var post = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var map = L.map('map', { zoomControl: false, attributionControl: true }).setView([${center.lat}, ${center.lng}], 13);
  L.tileLayer(${js(OSM_TILES)}, { maxZoom: 19, attribution: ${js(OSM_ATTRIBUTION)} }).addTo(map);
  map.attributionControl.setPrefix(false);

  var pins = L.layerGroup().addTo(map);
  var userDot = null, searchPin = null;
  var searchIcon = L.divIcon({ className: '', iconSize: [0, 0], html: ${js(SEARCH_PIN_HTML)} });

  function setPadding(p) {
    // Keep the attribution visible above the bottom panel.
    var bottom = document.querySelector('.leaflet-bottom');
    if (bottom) bottom.style.bottom = (p.bottom || 0) + 'px';
  }

  var handlers = {
    points: function (c) {
      pins.clearLayers();
      c.points.forEach(function (p) {
        var icon = L.divIcon({ className: '', iconSize: [0, 0], html: p.html });
        L.marker([p.lat, p.lng], { icon: icon, zIndexOffset: p.z, title: p.title })
          .on('click', function () { post({ type: 'select', id: p.id }); })
          .addTo(pins);
      });
    },
    user: function (c) {
      if (userDot) { map.removeLayer(userDot); userDot = null; }
      if (c.at) userDot = L.circleMarker([c.at.lat, c.at.lng], { radius: 8, color: '#FFFFFF', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(map);
    },
    search: function (c) {
      if (searchPin) { map.removeLayer(searchPin); searchPin = null; }
      if (c.at) searchPin = L.marker([c.at.lat, c.at.lng], { icon: searchIcon, zIndexOffset: 2000, title: c.at.label }).addTo(map);
    },
    padding: function (c) { setPadding(c.padding); },
    fit: function (c) {
      if (!c.points.length) return;
      var b = L.latLngBounds(c.points.map(function (p) { return [p.lat, p.lng]; }));
      map.fitBounds(b, {
        paddingTopLeft: [c.padding.left + 40, c.padding.top + 40],
        paddingBottomRight: [c.padding.right + 40, c.padding.bottom + 40],
        maxZoom: 15, animate: true
      });
    },
    focus: function (c) { map.panTo([c.at.lat, c.at.lng], { animate: true }); }
  };

  window.gr = { handle: function (c) { var h = handlers[c.type]; if (h) h(c); } };
  post({ type: 'ready' });
})();
</script>
</body></html>`;
}
