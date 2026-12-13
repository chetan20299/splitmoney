import React, { useEffect, useState } from 'react';
import { Tabs } from 'expo-router';
import { View, Text, Pressable, Easing } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Home, Users, ChartPie, Wallet, Settings } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { tap } from '../../ui/kit';

const ICONS: Record<string, typeof Home> = { index: Home, groups: Users, spends: ChartPie, personal: Wallet, settings: Settings };
const PILL_W = 58, PILL_H = 36;
type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

/**
 * Bottom tabs: a solid blue pill sits behind the active icon and slides (spring) to the tab you pick; the active icon
 * turns white and bold, its label bold blue. Inactive tabs stay muted. Big touch targets, labels always shown.
 */
function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useTheme();
  const [w, setW] = useState(0);
  const n = state.routes.length, tabW = w / n;
  const x = useSharedValue(0);
  useEffect(() => { if (w) x.value = withSpring(state.index * tabW + (tabW - PILL_W) / 2, { damping: 18, stiffness: 220, mass: 0.6 }); }, [state.index, w]); // eslint-disable-line react-hooks/exhaustive-deps -- x is stable
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const accent = c.dark ? '#3B82F6' : '#2563EB', label = c.dark ? '#93C5FD' : '#1D4ED8';
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', backgroundColor: c.tabBar, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10),
        shadowColor: '#0F172A', shadowOpacity: c.dark ? 0.4 : 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: -2 } }}>
      {!!w && (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 8, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, backgroundColor: accent,
          shadowColor: accent, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, pill]} />
      )}
      {state.routes.map((route, i) => {
        const focused = state.index === i, I = ICONS[route.name] ?? Home, title = descriptors[route.key].options.title ?? route.name;
        const press = () => {
          const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !ev.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable key={route.key} onPress={press} onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={title}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ height: PILL_H, justifyContent: 'center' }}>
              <I size={22} color={focused ? '#FFFFFF' : c.sub} strokeWidth={focused ? 2.6 : 1.9} />
            </View>
            <Text style={{ fontSize: 11, lineHeight: 15, fontWeight: focused ? '800' : '600', color: focused ? label : c.sub }} numberOfLines={1}>{title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const c = useTheme();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerShown: false,
        // Switching tabs: the new screen fades in with a short slide (direction follows the tab order).
        animation: 'shift',
        transitionSpec: { animation: 'timing', config: { duration: 220, easing: Easing.out(Easing.cubic) } },
        sceneStyle: { backgroundColor: c.bg },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups' }} />
      <Tabs.Screen name="spends" options={{ title: 'Spends' }} />
      <Tabs.Screen name="personal" options={{ title: 'Personal' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
