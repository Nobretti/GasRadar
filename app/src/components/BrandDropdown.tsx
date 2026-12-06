import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { api } from '../api/client';
import { useTheme } from '../theme';
import { BrandBadge } from './BrandBadge';
import { MultiSelectDropdown, SelectRow } from './MultiSelectDropdown';

interface Props {
  value: string[]; // selected brand codes; empty = all brands
  onChange: (brands: string[]) => void;
}

/** Multi-select dropdown of fuel station companies. */
export function BrandDropdown({ value, onChange }: Props) {
  const t = useTheme();
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: 60 * 60_000 });
  const brands = meta.data?.brands ?? [];

  const toggle = (code: string) =>
    onChange(value.includes(code) ? value.filter((b) => b !== code) : [...value, code]);

  const labelOf = (code: string) => brands.find((b) => b.code === code)?.label ?? code;
  const summary =
    value.length === 0
      ? 'Todas as marcas'
      : value.length <= 2
        ? value.map(labelOf).join(', ')
        : `${labelOf(value[0])} +${value.length - 1}`;

  return (
    <MultiSelectDropdown
      title="Marcas"
      summary={summary}
      active={value.length > 0}
      headerAction={{ label: 'Limpar', onPress: () => onChange([]), disabled: value.length === 0 }}
      doneLabel={value.length ? `Mostrar ${value.length} ${value.length === 1 ? 'marca' : 'marcas'}` : 'Concluído'}
    >
      {meta.isPending ? (
        <ActivityIndicator style={{ margin: 20 }} color={t.muted} />
      ) : meta.isError ? (
        <Text style={[styles.empty, { color: t.muted }]}>Não foi possível carregar as marcas.</Text>
      ) : (
        <>
          <SelectRow label="Todas as marcas" checked={value.length === 0} onPress={() => onChange([])} />
          {brands.map((b) => (
            <SelectRow
              key={b.code}
              label={b.label}
              count={b.station_count}
              checked={value.includes(b.code)}
              onPress={() => toggle(b.code)}
              icon={<BrandBadge brand={b.code} label={b.label} size={24} />}
            />
          ))}
        </>
      )}
    </MultiSelectDropdown>
  );
}

const styles = StyleSheet.create({
  empty: { padding: 16 },
});
