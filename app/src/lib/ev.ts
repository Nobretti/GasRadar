import type { ConnectorCode } from '@gasradar/shared';

export const CONNECTORS: { code: ConnectorCode; label: string; hint: string }[] = [
  { code: 'type2', label: 'Tipo 2', hint: 'AC · Mennekes' },
  { code: 'ccs2', label: 'CCS2', hint: 'DC rápido' },
  { code: 'chademo', label: 'CHAdeMO', hint: 'DC rápido' },
  { code: 'tesla', label: 'Tesla', hint: 'Supercharger' },
  { code: 'schuko', label: 'Schuko', hint: 'Tomada doméstica' },
  { code: 'other', label: 'Outros', hint: '' },
];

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
