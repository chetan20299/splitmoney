import { Tabs } from 'expo-router';
import { Platform, View, Easing } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Home, Users, ChartPie, Wallet, Settings } from '../../ui/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../ui/theme';
import { tap } from '../../ui/kit';

export default function TabsLayout() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  // Active tab: a solid pill behind the icon (pops in), bold coloured label; inactive tabs stay muted.
  // Colours chosen for clear contrast on both tab bars: light #FFFFFF, dark #0E182A.
  const pill = c.dark ? '#1E3A8A' : '#DBEAFE', active = c.dark ? '#BFDBFE' : '#1D4ED8';
  const icon = (I: typeof Home) => function TabIcon({ color, focused }: { color: any; focused: boolean }) {
    return (
      <View style={{ width: 60, height: 32, alignItems: 'center', justifyContent: 'center' }}>
        {focused && <Animated.View entering={ZoomIn.duration(220)} style={{ position: 'absolute', inset: 0, borderRadius: 16, backgroundColor: pill, borderWidth: c.dark ? 1 : 0, borderColor: '#3B82F6' }} />}
        <View style={{ position: 'relative' }}><I size={22} color={color} strokeWidth={focused ? 2.5 : 1.9} /></View>
      </View>
    );
  };
  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        // Switching tabs: the new screen fades in with a short slide (direction follows the tab order).
        animation: 'shift',
        transitionSpec: { animation: 'timing', config: { duration: 220, easing: Easing.out(Easing.cubic) } },
        tabBarActiveTintColor: active,
        tabBarInactiveTintColor: c.sub,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', lineHeight: 15, marginTop: 2, paddingBottom: 1 },
        tabBarStyle: {
          backgroundColor: c.tabBar, borderTopColor: c.border, height: 78 + insets.bottom, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12),
          ...(Platform.OS === 'android' ? { elevation: 12 } : {}),
        },
        sceneStyle: { backgroundColor: c.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon(Home) }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarIcon: icon(Users) }} />
      <Tabs.Screen name="spends" options={{ title: 'Spends', tabBarIcon: icon(ChartPie) }} />
      <Tabs.Screen name="personal" options={{ title: 'Personal', tabBarIcon: icon(Wallet) }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon(Settings) }} />
    </Tabs>
  );
}
