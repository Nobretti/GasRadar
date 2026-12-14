import { Image, StyleSheet, Text, View } from 'react-native';
import { brandColor, brandInitials, brandLogo } from '../lib/brands';
import { usePrefs } from '../state/prefs';

export function BrandBadge({ brand, label, size = 40 }: { brand: string; label: string; size?: number }) {
  const { showLogos } = usePrefs();
  const logo = showLogos ? brandLogo(brand) : undefined;
  const round = { width: size, height: size, borderRadius: size / 2 };

  if (logo) {
    const pad = Math.round(size * 0.12);
    return (
      <View style={[styles.badge, styles.logoBadge, round, { padding: pad }]}>
        <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel={label} />
      </View>
    );
  }

  return (
    <View style={[styles.badge, round, { backgroundColor: brandColor(brand) }]}>
      <Text style={[styles.text, { fontSize: size * 0.36 }]}>{brandInitials(label)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  logoBadge: { backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#D1D5DB' },
  logo: { width: '100%', height: '100%' },
  text: { color: '#fff', fontWeight: '800' },
});
