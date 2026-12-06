import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Mode } from '../state/prefs';
import { useTheme } from '../theme';

const OPTIONS: { mode: Mode; label: string; a11y: string }[] = [
  { mode: 'fuel', label: '⛽', a11y: 'Combustível' },
  { mode: 'ev', label: '⚡', a11y: 'Elétrico' },
];

/**
 * Two-segment pill (icons only) switching between fuel and EV chargers.
 * `flat` drops the shadow for use inside the search bar.
 */
export function ModeToggle({ value, onChange, flat }: { value: Mode; onChange: (m: Mode) => void; flat?: boolean }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      style={[
        styles.wrap,
        flat ? { backgroundColor: t.surface, elevation: 0, shadowOpacity: 0 } : { backgroundColor: t.bg, shadowColor: t.shadow },
      ]}
    >
      {OPTIONS.map((o) => {
        const active = o.mode === value;
        return (
          <Pressable
            key={o.mode}
            onPress={() => onChange(o.mode)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.a11y}
            style={[styles.seg, active && { backgroundColor: t.chipActive }]}
          >
            <Text style={styles.icon}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderRadius: 20,
    padding: 3,
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  seg: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 17 },
  icon: { fontSize: 15 },
});
