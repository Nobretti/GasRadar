import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';

type NavApp = { name: string; url: (lat: number, lng: number, label: string) => string };

const APPS: NavApp[] = [
  { name: 'Waze', url: (lat, lng) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes` },
  {
    name: 'Google Maps',
    url: (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`,
  },
  ...(Platform.OS === 'ios'
    ? [{ name: 'Apple Maps', url: (lat: number, lng: number, label: string) => `maps://?daddr=${lat},${lng}&q=${encodeURIComponent(label)}` }]
    : []),
];

/** Let the user pick a navigation app and open directions to the station. */
export function openDirections(lat: number, lng: number, label: string) {
  const open = (app: NavApp) => Linking.openURL(app.url(lat, lng, label)).catch(() => {});
  if (Platform.OS === 'web') {
    // Desktop browser: Alert is a no-op on web, so open Google Maps directions in a new tab.
    window.open(APPS[1].url(lat, lng, label), '_blank', 'noopener');
    return;
  }
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: label, options: [...APPS.map((a) => a.name), 'Cancelar'], cancelButtonIndex: APPS.length },
      (i) => i < APPS.length && open(APPS[i]),
    );
  } else {
    Alert.alert('Navegar com', label, [
      ...APPS.map((a) => ({ text: a.name, onPress: () => open(a) })),
      { text: 'Cancelar', style: 'cancel' as const },
    ]);
  }
}
