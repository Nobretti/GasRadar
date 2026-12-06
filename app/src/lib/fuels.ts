import type { FuelCode } from '@gasradar/shared';

export const FUELS: { code: FuelCode; short: string; label: string }[] = [
  { code: 'gasoleo_simples', short: 'Gasóleo', label: 'Gasóleo simples' },
  { code: 'gasolina_95', short: 'Gasolina 95', label: 'Gasolina simples 95' },
  { code: 'gasoleo_especial', short: 'Gasóleo+', label: 'Gasóleo especial' },
  { code: 'gasolina_95_especial', short: 'Gasolina 95+', label: 'Gasolina especial 95' },
  { code: 'gasolina_98', short: 'Gasolina 98', label: 'Gasolina 98' },
  { code: 'gasolina_98_especial', short: 'Gasolina 98+', label: 'Gasolina especial 98' },
  { code: 'gpl', short: 'GPL', label: 'GPL Auto' },
];

export function fuelLabel(code: FuelCode): string {
  return FUELS.find((f) => f.code === code)?.label ?? code;
}

export function fuelShort(code: FuelCode): string {
  return FUELS.find((f) => f.code === code)?.short ?? code;
}

/** Toggle a fuel in a selection, never leaving it empty. Keeps the canonical FUELS order. */
export function toggleFuel(selected: FuelCode[], code: FuelCode): FuelCode[] {
  if (selected.includes(code)) return selected.length > 1 ? selected.filter((f) => f !== code) : selected;
  return FUELS.map((f) => f.code).filter((c) => c === code || selected.includes(c));
}
