import { Tabs } from 'expo-router';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Home, Users, ListOrdered, Wallet, Settings } from '../../ui/icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../ui/theme';
import { tap } from '../../ui/kit';

export default function TabsLayout() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const tiny = useWindowDimensions().width < 360; // 320pt phones: 'Transactions' does not fit a fifth of the bar
  // Active tab: filled pill behind the icon + primary colour; inactive tabs stay muted.
  const icon = (I: typeof Home) => function TabIcon({ color, focused }: { color: any; focused: boolean }) {
    return (
      <View style={{ width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? c.primarySoft : 'transparent' }}>
        <I size={22} color={color} strokeWidth={focused ? 2.5 : 1.9} />
      </View>
    );
  };
  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.dark ? '#93C5FD' : c.primary,
        tabBarInactiveTintColor: c.sub,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', lineHeight: 16, marginTop: 2 },
        tabBarStyle: {
          backgroundColor: c.tabBar, borderTopColor: c.border, height: 74 + insets.bottom, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12),
          ...(Platform.OS === 'android' ? { elevation: 12 } : {}),
        },
        sceneStyle: { backgroundColor: c.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon(Home) }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarIcon: icon(Users) }} />
      <Tabs.Screen name="transactions" options={{ title: 'Transactions', tabBarLabel: tiny ? 'History' : 'Transactions', tabBarIcon: icon(ListOrdered) }} />
      <Tabs.Screen name="personal" options={{ title: 'Personal', tabBarIcon: icon(Wallet) }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon(Settings) }} />
    </Tabs>
  );
}
