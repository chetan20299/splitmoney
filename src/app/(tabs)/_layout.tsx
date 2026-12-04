import { Tabs } from 'expo-router';
import { Platform, useWindowDimensions } from 'react-native';
import { Home, Users, ListOrdered, Wallet, Settings } from '../../ui/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../ui/theme';
import { tap } from '../../ui/kit';

export default function TabsLayout() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const tiny = useWindowDimensions().width < 360; // 320pt phones: 'Transactions' does not fit a fifth of the bar
  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.faint,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', lineHeight: 16 },
        tabBarStyle: {
          backgroundColor: c.tabBar, borderTopColor: c.border, height: 72 + insets.bottom, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 12),
          ...(Platform.OS === 'android' ? { elevation: 12 } : {}),
        },
        sceneStyle: { backgroundColor: c.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color, focused }) => <Home size={23} color={color} strokeWidth={focused ? 2.4 : 2} /> }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarIcon: ({ color, focused }) => <Users size={23} color={color} strokeWidth={focused ? 2.4 : 2} /> }} />
      <Tabs.Screen name="transactions" options={{ title: 'Transactions', tabBarLabel: tiny ? 'History' : 'Transactions', tabBarIcon: ({ color, focused }) => <ListOrdered size={23} color={color} strokeWidth={focused ? 2.4 : 2} /> }} />
      <Tabs.Screen name="personal" options={{ title: 'Personal', tabBarIcon: ({ color, focused }) => <Wallet size={23} color={color} strokeWidth={focused ? 2.4 : 2} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, focused }) => <Settings size={23} color={color} strokeWidth={focused ? 2.4 : 2} /> }} />
    </Tabs>
  );
}
