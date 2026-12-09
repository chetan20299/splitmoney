import { useColorScheme, TextStyle } from 'react-native';
import { useSettings } from '../state/settings';

const shared = { navy: '#172554', royal: '#2563EB' };

export const light = {
  ...shared,
  dark: false,
  bg: '#F8FAFC', card: '#FFFFFF', cardAlt: '#F1F5F9', border: '#E2E8F0',
  text: '#0F172A', sub: '#64748B', faint: '#94A3B8',
  primary: '#2563EB', primarySoft: '#DBEAFE', onPrimary: '#FFFFFF',
  green: '#059669', greenSoft: '#D1FAE5',
  red: '#DC2626', redSoft: '#FEE2E2',
  orange: '#D97706', orangeSoft: '#FEF3C7',
  blue: '#2563EB', blueSoft: '#DBEAFE',
  heroFrom: '#172554', heroTo: '#2563EB',
  shadow: 'rgba(15,23,42,0.08)',
  tabBar: '#FFFFFF',
};
export type Palette = typeof light;

export const dark: Palette = {
  ...shared,
  dark: true,
  bg: '#0B1220', card: '#111C30', cardAlt: '#0F1A2E', border: '#1E2A44',
  text: '#E8EEF8', sub: '#94A3B8', faint: '#64748B',
  primary: '#3B82F6', primarySoft: '#172554', onPrimary: '#FFFFFF',
  green: '#10B981', greenSoft: '#06281F',
  red: '#F87171', redSoft: '#3A1414',
  orange: '#F59E0B', orangeSoft: '#33240A',
  blue: '#60A5FA', blueSoft: '#13244A',
  heroFrom: '#0F1D4A', heroTo: '#1D4ED8',
  shadow: 'rgba(0,0,0,0.4)',
  tabBar: '#0E182A',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };

const num: TextStyle = { fontVariant: ['tabular-nums'] };
export const type = {
  display: { fontSize: 34, fontWeight: '800', letterSpacing: -0.8, ...num } as TextStyle,
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 } as TextStyle,
  heading: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 } as TextStyle,
  body: { fontSize: 15, fontWeight: '400' } as TextStyle,
  bodyStrong: { fontSize: 15, fontWeight: '600' } as TextStyle,
  caption: { fontSize: 13, fontWeight: '500' } as TextStyle,
  micro: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' } as TextStyle,
  amount: { fontSize: 16, fontWeight: '800', ...num } as TextStyle,
};

export const GROUP_COLORS = ['#2563EB', '#059669', '#D97706', '#DC2626', '#7C3AED', '#DB2777', '#0891B2', '#172554',
  '#4F46E5', '#0D9488', '#65A30D', '#EA580C', '#C026D3', '#E11D48', '#475569', '#92400E'];

export function useTheme(): Palette {
  const mode = useSettings((s) => s.theme);
  const sys = useColorScheme();
  return (mode === 'system' ? sys === 'dark' : mode === 'dark') ? dark : light;
}

export const shadow = (c: Palette) => ({
  shadowColor: '#0F172A', shadowOpacity: c.dark ? 0 : 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: c.dark ? 0 : 2,
});
