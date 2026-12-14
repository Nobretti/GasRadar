import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StationResult } from '@gasradar/shared';
import { BrandBadge } from './BrandBadge';
import { CheapestIcon, GoIcon } from './Icons';
import { byFuelOrder, fuelLabel, fuelShort } from '../lib/fuels';
import { formatAge, formatDistance, formatPrice, formatUpdated, isStale } from '../lib/format';
import { openDirections } from '../lib/navigate';
import { useTheme } from '../theme';

/** The big card: the cheapest (or selected) station, with a single Go button. */
export function StationHero({ station, cheapest }: { station: StationResult; cheapest: boolean }) {
  const t = useTheme();
  const stale = isStale(station.reported_at);
  return (
    <View style={styles.card}>
      {cheapest && (
        <View style={[styles.tag, { backgroundColor: t.primary }]}>
          <CheapestIcon size={18} color={t.primaryText} />
        </View>
      )}
      <View style={styles.row}>
        <BrandBadge brand={station.brand} label={station.brand_label} size={48} />
        <View style={styles.info}>
          <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
            {station.name}
          </Text>
          <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
            {[station.address, station.locality].filter(Boolean).join(', ') || station.brand_label}
          </Text>
        </View>
      </View>
      <View style={[styles.row, styles.bottom]}>
        {/* flex: 1 so a long fuel name / age wraps here instead of pushing the Go button off-screen. */}
        <View style={styles.info}>
          <Text style={[styles.price, { color: stale ? t.muted : t.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {formatPrice(station.price)}
          </Text>
          <Text style={[styles.meta, { color: t.muted }]} numberOfLines={2}>
            {station.fuel ? fuelLabel(station.fuel) : 'Preço indisponível'} · {formatDistance(station.distance_m)}
          </Text>
          {station.reported_at && (
            // DGEG's reuse terms: name the source and the date-time of the last price update.
            <Text style={[styles.updated, { color: stale ? '#B45309' : t.muted }]} numberOfLines={1}>
              {stale ? '⚠ ' : ''}DGEG · {formatUpdated(station.reported_at)} ({formatAge(station.reported_at)})
            </Text>
          )}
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
      {station.prices.length > 1 && (
        <View style={styles.others}>
          {byFuelOrder(station.prices.slice(1)).map((p) => (
            <View key={p.fuel} style={[styles.otherPill, { backgroundColor: t.surface }]}>
              <Text style={[styles.otherFuel, { color: t.muted }]}>{fuelShort(p.fuel)}</Text>
              <Text style={[styles.otherPrice, { color: isStale(p.reported_at) ? t.muted : t.text }]}>{formatPrice(p.price)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  info: { flex: 1 },
  name: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 2 },
  bottom: { justifyContent: 'space-between' },
  price: { fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  meta: { fontSize: 13, marginTop: 2 },
  updated: { fontSize: 12, marginTop: 2 },
  go: { paddingHorizontal: 26, paddingVertical: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  others: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  otherPill: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  otherFuel: { fontSize: 12, fontWeight: '600' },
  otherPrice: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
