// HTML for the Leaflet map pins, shared by the web map (StationMap.web.tsx) and the Android
// WebView map (StationMap.android.tsx), so both look the same.
import type { MapPoint } from './StationMap.types';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A price / power pill with a pointer, bottom-centred on its coordinate. */
export function pillHtml(p: MapPoint, best: boolean, selected: boolean): string {
  const bg = best ? '#16A34A' : selected ? '#111827' : '#FFFFFF';
  const fg = best || selected ? '#FFFFFF' : '#111827';
  const border = selected ? '#16A34A' : 'rgba(0,0,0,0.15)';
  const dot = escapeHtml(p.dotColor);
  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
      <div style="display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:14px;background:${bg};border:1px solid ${border};box-shadow:0 2px 6px rgba(0,0,0,.18);white-space:nowrap;cursor:pointer">
        <span style="width:8px;height:8px;border-radius:4px;background:${dot}"></span>
        <span style="font-weight:800;font-size:13px;color:${fg};font-variant-numeric:tabular-nums">${escapeHtml(p.label)}</span>
      </div>
      <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${bg};margin-top:-1px"></div>
    </div>`;
}

/** The searched-place pin. */
export const SEARCH_PIN_HTML =
  '<div style="transform:translate(-50%,-100%);font-size:30px;line-height:30px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.3))">\u{1F4CD}</div>';

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
