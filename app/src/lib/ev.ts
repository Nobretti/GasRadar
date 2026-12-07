import type { ConnectorCode } from '@gasradar/shared';

export type ConnectorGroupId = 'dc' | 'ac' | 'other';

/** Plug families, in display order. */
export const CONNECTOR_GROUPS: { id: ConnectorGroupId; label: string }[] = [
  { id: 'dc', label: 'DC · carregamento rápido' },
  { id: 'ac', label: 'AC · carregamento normal' },
  { id: 'other', label: 'Outras' },
];

/** Every plug type, grouped by family. */
export const CONNECTORS: { code: ConnectorCode; group: ConnectorGroupId; label: string; hint: string }[] = [
  { code: 'ccs2', group: 'dc', label: 'CCS2', hint: 'Combo' },
  { code: 'chademo', group: 'dc', label: 'CHAdeMO', hint: '' },
  { code: 'tesla', group: 'dc', label: 'Tesla', hint: 'Supercharger' },
  { code: 'type2', group: 'ac', label: 'Tipo 2', hint: 'Mennekes' },
  { code: 'schuko', group: 'ac', label: 'Schuko', hint: 'Tomada doméstica' },
  { code: 'other', group: 'other', label: 'Outros', hint: '' },
];

export const CONNECTORS_BY_GROUP = CONNECTOR_GROUPS.map((g) => ({
  ...g,
  connectors: CONNECTORS.filter((c) => c.group === g.id),
}));

const ORDER = new Map(CONNECTORS.map((c, i) => [c.code, i]));
/** Sort a selection into the grouped display order. */
export function sortConnectors(codes: ConnectorCode[]): ConnectorCode[] {
  return [...codes].sort((a, b) => (ORDER.get(a) ?? 99) - (ORDER.get(b) ?? 99));
}

export function connectorLabel(code: ConnectorCode): string {
  return CONNECTORS.find((c) => c.code === code)?.label ?? code;
}

/** Minimum-power filter options (0 = any). */
export const POWER_OPTIONS: { kw: number; label: string; short: string }[] = [
  { kw: 0, label: 'Qualquer potência', short: 'Potência' },
  { kw: 22, label: '22 kW ou mais', short: '22+ kW' },
  { kw: 50, label: '50 kW ou mais', short: '50+ kW' },
  { kw: 150, label: '150 kW ou mais', short: '150+ kW' },
];

export function formatKw(kw: number | null): string {
  if (kw == null) return '— kW';
  return `${Number.isInteger(kw) ? kw : kw.toFixed(1).replace('.', ',')} kW`;
}

/** Colour by charging speed: slow AC, fast DC, ultra-fast DC. */
export function speedColor(kw: number | null): string {
  if (kw == null) return '#9CA3AF';
  if (kw >= 150) return '#7C3AED';
  if (kw >= 50) return '#2563EB';
  return '#0D9488';
}
