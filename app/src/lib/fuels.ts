import type { FuelCode } from '@gasradar/shared';

export type FuelGroupId = 'gasolina' | 'gasoleo' | 'gpl';

/** Fuel families, in display order. */
export const FUEL_GROUPS: { id: FuelGroupId; label: string }[] = [
  { id: 'gasolina', label: 'Gasolina' },
  { id: 'gasoleo', label: 'Gasóleo' },
  { id: 'gpl', label: 'GPL' },
];

/** Every fuel, grouped by family (this order is used everywhere fuels are listed). */
export const FUELS: { code: FuelCode; group: FuelGroupId; short: string; label: string }[] = [
  { code: 'gasolina_95', group: 'gasolina', short: 'Gasolina 95', label: 'Gasolina simples 95' },
  { code: 'gasolina_95_especial', group: 'gasolina', short: 'Gasolina 95+', label: 'Gasolina especial 95' },
  { code: 'gasolina_98', group: 'gasolina', short: 'Gasolina 98', label: 'Gasolina 98' },
  { code: 'gasolina_98_especial', group: 'gasolina', short: 'Gasolina 98+', label: 'Gasolina especial 98' },
  { code: 'gasoleo_simples', group: 'gasoleo', short: 'Gasóleo', label: 'Gasóleo simples' },
  { code: 'gasoleo_especial', group: 'gasoleo', short: 'Gasóleo+', label: 'Gasóleo especial' },
  { code: 'gpl', group: 'gpl', short: 'GPL', label: 'GPL Auto' },
];

/** FUEL_GROUPS with their fuels, for grouped pickers. */
export const FUELS_BY_GROUP = FUEL_GROUPS.map((g) => ({ ...g, fuels: FUELS.filter((f) => f.group === g.id) }));

const ORDER = new Map(FUELS.map((f, i) => [f.code, i]));
/** Sort anything with a `fuel` code into the grouped display order. */
export function byFuelOrder<T extends { fuel: FuelCode }>(items: T[]): T[] {
  return [...items].sort((a, b) => (ORDER.get(a.fuel) ?? 99) - (ORDER.get(b.fuel) ?? 99));
}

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
