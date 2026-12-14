import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StationResult } from '@gasradar/shared';
import { BrandBadge } from './BrandBadge';
import { fuelShort } from '../lib/fuels';
import { formatDistance, formatPrice, formatUpdated, isStale } from '../lib/format';
import { useTheme } from '../theme';

export function StationRow({
  station,
  showFuel,
  onPress,
}: {
  station: StationResult;
  showFuel: boolean; // label the price with its fuel (several fuels selected)
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <BrandBadge brand={station.brand} label={station.brand_label} size={32} />
      <View style={styles.info}>
        <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
          {station.name}
        </Text>
        <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
          {[
            formatDistance(station.distance_m),
            // When the station reported this price (DGEG's reuse terms ask for it next to the price).
            station.reported_at ? formatUpdated(station.reported_at) : null,
            station.locality ?? station.municipality ?? station.brand_label,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View style={styles.priceCol}>
        <Text style={[styles.price, { color: isStale(station.reported_at) ? t.muted : t.text }]}>
          {formatPrice(station.price)}
        </Text>
        {showFuel && station.fuel && (
          <Text style={[styles.fuel, { color: t.muted }]} numberOfLines={1}>
            {fuelShort(station.fuel)}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600' },
  sub: { fontSize: 12, marginTop: 1 },
  priceCol: { alignItems: 'flex-end', maxWidth: '40%' },
  price: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  fuel: { fontSize: 11, fontWeight: '600', marginTop: 1 },
});
