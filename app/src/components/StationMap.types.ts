export type LatLng = { lat: number; lng: number };
export type Padding = { top: number; right: number; bottom: number; left: number };

/** A labelled pin: a fuel price, or a charger's power in electric mode. */
export interface MapPoint extends LatLng {
  id: number;
  label: string; // text in the pill, e.g. "1,659" or "150 kW"
  dotColor: string; // brand colour, or charging-speed colour
  title: string; // tooltip / accessibility
}

export interface StationMapProps {
  initialCenter: LatLng;
  userLocation: LatLng | null;
  searchPin: (LatLng & { label: string }) | null;
  points: MapPoint[];
  /** Highlighted in green: the cheapest station, or the nearest charger. */
  bestId: number | null;
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Area covered by overlays (search bar, panel) that the map should keep content out of. */
  padding: Padding;
}

export interface StationMapHandle {
  fitTo: (points: LatLng[]) => void;
  focus: (p: LatLng) => void;
}
