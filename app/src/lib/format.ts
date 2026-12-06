export function formatPrice(p: number | null): string {
  return p == null ? '—' : `${p.toFixed(3).replace('.', ',')} €`;
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 1 : 0).replace('.', ',')} km`;
}

export function formatAge(iso: string | null, now = Date.now()): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `há ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

/** Prices unchanged for over a week are shown muted: possibly no longer accurate. */
export function isStale(iso: string | null, now = Date.now()): boolean {
  return !!iso && now - new Date(iso).getTime() > 7 * 24 * 3600 * 1000;
}
