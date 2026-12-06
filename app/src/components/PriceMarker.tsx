import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import type { MapPoint } from './StationMap.types';

interface Props {
  point: MapPoint;
  best: boolean;
  selected: boolean;
  onPress: (id: number) => void;
}

/** Pill marker with a coloured dot and a label (price or kW). */
export const PriceMarker = memo(function PriceMarker({ point, best, selected, onPress }: Props) {
  // Custom marker views must re-render natively when content changes, then stop tracking for performance.
  const [track, setTrack] = useState(true);
  useEffect(() => {
    setTrack(true);
    const t = setTimeout(() => setTrack(false), 400);
    return () => clearTimeout(t);
  }, [selected, best, point.label, point.dotColor]);

  const bg = best ? '#16A34A' : selected ? '#111827' : '#FFFFFF';
  const fg = best || selected ? '#FFFFFF' : '#111827';
  return (
    <Marker
      coordinate={{ latitude: point.lat, longitude: point.lng }}
      onPress={(e) => {
        e.stopPropagation();
        onPress(point.id);
      }}
      tracksViewChanges={track}
      zIndex={best ? 3 : selected ? 2 : 1}
      anchor={{ x: 0.5, y: 1 }}
      accessibilityLabel={point.title}
    >
      <View style={styles.wrap}>
        <View style={[styles.pill, { backgroundColor: bg, borderColor: selected ? '#16A34A' : 'rgba(0,0,0,0.12)' }]}>
          <View style={[styles.dot, { backgroundColor: point.dotColor }]} />
          <Text style={[styles.label, { color: fg }]}>{point.label}</Text>
        </View>
        <View style={[styles.tip, { borderTopColor: bg }]} />
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 5,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontWeight: '800', fontSize: 13, fontVariant: ['tabular-nums'] },
  tip: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -1,
  },
});
