import type { ConnectorCode, EvLiveStatus, EvStationResult } from '@gasradar/shared';
import { estimateChargeMinutes, formatChargeTime, type CarProfile } from '@gasradar/shared/chargeTime';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { connectorLabel, formatKw, speedColor } from '../lib/ev';
import { formatAge, formatDistance } from '../lib/format';
import { openDirections } from '../lib/navigate';
import { GoIcon } from './Icons';
import { useTheme } from '../theme';

export function EvBadge({ kw, size }: { kw: number | null; size: number }) {
  return (
    <View style={[styles.badge, { width: size, height: size, borderRadius: size / 2, backgroundColor: speedColor(kw) }]}>
      <Text style={{ fontSize: size * 0.45, color: '#fff' }}>⚡</Text>
    </View>
  );
}

/** "3 de 4 livres", shown only when a live-status provider has fresh data. */
export function LiveBadge({ live, compact }: { live: EvLiveStatus; compact?: boolean }) {
  const free = live.available > 0;
  const bg = free ? '#DCFCE7' : '#FEF3C7';
  const fg = free ? '#166534' : '#92400E';
  const text = free
    ? compact
      ? `${live.available}/${live.total} livres`
      : `${live.available} de ${live.total} ${live.total === 1 ? 'livre' : 'livres'}`
    : compact
      ? 'Ocupado'
      : 'Todos ocupados — pode haver fila';
  return (
    <View style={[styles.live, { backgroundColor: bg }]}>
      <Text style={[styles.liveText, { color: fg }]}>{text}</Text>
    </View>
  );
}

/** The big card in electric mode: the nearest (or selected) charger and its charge-time estimate. */
export function EvStationHero({
  station,
  nearest,
  car,
  allowed,
}: {
  station: EvStationResult;
  nearest: boolean;
  car: CarProfile;
  allowed: ConnectorCode[];
}) {
  const t = useTheme();
  const est = estimateChargeMinutes(station.connectors, car, allowed);
  const sub = [station.operator, [station.address, station.locality].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  return (
    <View style={styles.card}>
      {nearest && (
        <View style={[styles.tag, { backgroundColor: t.primary }]}>
          <Text style={[styles.tagText, { color: t.primaryText }]}>MAIS PERTO</Text>
        </View>
      )}
      <View style={styles.row}>
        <EvBadge kw={station.max_power_kw} size={48} />
        <View style={styles.info}>
          <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
            {station.name}
          </Text>
          {!!sub && (
            <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
              {sub}
            </Text>
          )}
        </View>
      </View>

      <View style={[styles.row, styles.bottom]}>
        <View style={styles.info}>
          <Text style={[styles.big, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {est ? `≈ ${formatChargeTime(est.minutes)}` : formatKw(station.max_power_kw)}
          </Text>
          <Text style={[styles.meta, { color: t.muted }]} numberOfLines={2}>
            {est
              ? `${car.fromPct}→${car.toPct}% · ${connectorLabel(est.connector)} a ~${formatKw(est.power_kw)} · ${formatDistance(station.distance_m)}`
              : `Potência desconhecida · ${formatDistance(station.distance_m)}`}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Ir para ${station.name}`}
          onPress={() => openDirections(station.lat, station.lng, station.name)}
          style={({ pressed }) => [styles.go, { backgroundColor: t.primary, opacity: pressed ? 0.8 : 1 }]}
        >
          <GoIcon size={24} color={t.primaryText} />
        </Pressable>
      </View>

      {station.live ? (
        <View style={styles.liveRow}>
          <LiveBadge live={station.live} />
          <Text style={[styles.liveAge, { color: t.muted }]}>{formatAge(station.live.observed_at)}</Text>
        </View>
      ) : (
        <Text style={[styles.liveAge, { color: t.muted }]}>Estado em tempo real indisponível</Text>
      )}

      {station.connectors.length > 0 && (
        <View style={styles.pills}>
          {station.connectors.map((c, i) => (
            <View key={i} style={[styles.pill, { backgroundColor: t.surface }]}>
              <Text style={[styles.pillText, { color: t.text }]}>
                {connectorLabel(c.connector)} · {formatKw(c.power_kw)}
                {c.quantity > 1 ? ` ×${c.quantity}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!!station.usage_cost && (
        <Text style={[styles.cost, { color: t.muted }]} numberOfLines={2}>
          Preço: {station.usage_cost}
        </Text>
      )}
    </View>
  );
}

export function EvStationRow({
  station,
  car,
  allowed,
  onPress,
}: {
  station: EvStationResult;
  car: CarProfile;
  allowed: ConnectorCode[];
  onPress: () => void;
}) {
  const t = useTheme();
  const est = estimateChargeMinutes(station.connectors, car, allowed);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.7 : 1 }]}>
      <EvBadge kw={station.max_power_kw} size={32} />
      <View style={styles.info}>
        <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
          {station.name}
        </Text>
        <Text style={[styles.rowSub, { color: t.muted }]} numberOfLines={1}>
          {[formatDistance(station.distance_m), station.max_power_kw != null ? formatKw(station.max_power_kw) : null, station.operator]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.rowTime, { color: est ? t.text : t.muted }]}>{est ? formatChargeTime(est.minutes) : '—'}</Text>
        {station.live && <LiveBadge live={station.live} compact />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
  card: { gap: 10 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tagText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1 },
  name: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 2 },
  bottom: { justifyContent: 'space-between' },
  big: { fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  meta: { fontSize: 13, marginTop: 2 },
  go: { paddingHorizontal: 26, paddingVertical: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  live: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  liveText: { fontSize: 12, fontWeight: '700' },
  liveAge: { fontSize: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, maxWidth: '100%' },
  pillText: { fontSize: 12, fontWeight: '600' },
  cost: { fontSize: 12 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  rowName: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 1 },
  right: { alignItems: 'flex-end', gap: 3, maxWidth: '40%' },
  rowTime: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
