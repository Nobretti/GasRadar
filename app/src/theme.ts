import { useColorScheme } from 'react-native';

const light = {
  bg: '#FFFFFF',
  surface: '#F4F5F7',
  text: '#111827',
  muted: '#6B7280',
  border: '#E5E7EB',
  primary: '#16A34A', // cheapest / go
  primaryText: '#FFFFFF',
  chipActive: '#111827',
  chipActiveText: '#FFFFFF',
  shadow: '#000000',
};

const dark: typeof light = {
  bg: '#111418',
  surface: '#1C2026',
  text: '#F3F4F6',
  muted: '#9CA3AF',
  border: '#2A2F37',
  primary: '#22C55E',
  primaryText: '#05250F',
  chipActive: '#F3F4F6',
  chipActiveText: '#111418',
  shadow: '#000000',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
