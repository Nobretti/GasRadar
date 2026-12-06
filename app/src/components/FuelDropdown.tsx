import type { FuelCode } from '@gasradar/shared';
import { FUELS, fuelShort, toggleFuel } from '../lib/fuels';
import { MultiSelectDropdown, SelectRow } from './MultiSelectDropdown';

interface Props {
  value: FuelCode[]; // selected fuels; always at least one
  onChange: (fuels: FuelCode[]) => void;
}

/** Multi-select dropdown of fuel types. The last selected fuel cannot be unticked. */
export function FuelDropdown({ value, onChange }: Props) {
  const summary =
    value.length <= 2 ? value.map(fuelShort).join(', ') : `${fuelShort(value[0])} +${value.length - 1}`;

  return (
    <MultiSelectDropdown
      title="Combustíveis"
      summary={summary}
      active
      doneLabel={`Mostrar ${value.length} ${value.length === 1 ? 'combustível' : 'combustíveis'}`}
    >
      {FUELS.map((f) => (
        <SelectRow
          key={f.code}
          label={f.label}
          checked={value.includes(f.code)}
          onPress={() => onChange(toggleFuel(value, f.code))}
        />
      ))}
    </MultiSelectDropdown>
  );
}
