import type { ConnectorCode } from '@gasradar/shared';
import { Fragment } from 'react';
import { CONNECTORS_BY_GROUP, connectorLabel, POWER_OPTIONS, sortConnectors } from '../lib/ev';
import { MultiSelectDropdown, SelectGroupHeader, SelectRow } from './MultiSelectDropdown';

/** Multi-select of plug types, grouped DC / AC / other; empty = any. */
export function ConnectorDropdown({ value, onChange }: { value: ConnectorCode[]; onChange: (c: ConnectorCode[]) => void }) {
  const toggle = (code: ConnectorCode) =>
    onChange(value.includes(code) ? value.filter((c) => c !== code) : sortConnectors([...value, code]));
  const summary =
    value.length === 0
      ? 'Fichas'
      : value.length <= 2
        ? value.map(connectorLabel).join(', ')
        : `${connectorLabel(value[0])} +${value.length - 1}`;

  return (
    <MultiSelectDropdown
      title="Fichas"
      summary={summary}
      active={value.length > 0}
      headerAction={{ label: 'Limpar', onPress: () => onChange([]), disabled: value.length === 0 }}
      doneLabel="Concluído"
    >
      <SelectRow label="Todas as fichas" checked={value.length === 0} onPress={() => onChange([])} />
      {CONNECTORS_BY_GROUP.map((g) => (
        <Fragment key={g.id}>
          <SelectGroupHeader label={g.label} />
          {g.connectors.map((c) => (
            <SelectRow
              key={c.code}
              label={c.label}
              detail={c.hint || undefined}
              checked={value.includes(c.code)}
              onPress={() => toggle(c.code)}
            />
          ))}
        </Fragment>
      ))}
    </MultiSelectDropdown>
  );
}

/** Single choice of minimum charging power. */
export function PowerDropdown({ value, onChange }: { value: number; onChange: (kw: number) => void }) {
  const current = POWER_OPTIONS.find((o) => o.kw === value) ?? POWER_OPTIONS[0];
  return (
    <MultiSelectDropdown title="Potência" summary={current.short} active={value > 0} doneLabel="Concluído">
      {POWER_OPTIONS.map((o) => (
        <SelectRow key={o.kw} label={o.label} checked={o.kw === value} onPress={() => onChange(o.kw)} />
      ))}
    </MultiSelectDropdown>
  );
}
