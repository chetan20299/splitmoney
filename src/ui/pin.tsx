// 4-digit PIN pad (Groups › Hidden). Big keys for thumbs; a hardware/desktop keyboard works too.
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSequence, withTiming } from 'react-native-reanimated';
import { Delete, Lock } from './icons';
import { useTheme, type, space } from './theme';

/** onDone gets the 4 digits; return false to shake and clear (wrong PIN). */
export function PinPad({ title, sub, onDone, footer }: { title: string; sub?: string; onDone: (pin: string) => boolean | void; footer?: React.ReactNode }) {
  const c = useTheme();
  const [pin, setPin] = useState('');
  const x = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const press = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) setTimeout(() => {
      if (onDone(next) === false) { x.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 })); }
      setPin('');
    }, 120);
  };
  const back = () => setPin((p) => p.slice(0, -1));
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') back(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  const key = (label: string, onPress: () => void, a11y = label, content?: React.ReactNode) => (
    <Pressable key={a11y} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}
      style={({ pressed }) => ({ width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.primarySoft : label ? c.card : 'transparent', borderWidth: label ? 1 : 0, borderColor: c.border })}>
      {content ?? <Text style={{ fontSize: 26, fontWeight: '600', color: c.text }}>{label}</Text>}
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.lg }}>
      <View style={{ width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft }}><Lock size={26} color={c.primary} /></View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text style={[type.heading, { color: c.text }]}>{title}</Text>
        {!!sub && <Text style={[type.caption, { color: c.sub, textAlign: 'center' }]}>{sub}</Text>}
      </View>
      <Animated.View style={[{ flexDirection: 'row', gap: 16 }, shake]} accessibilityLabel={`${pin.length} of 4 digits entered`}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: i < pin.length ? c.primary : 'transparent', borderWidth: 2, borderColor: i < pin.length ? c.primary : c.faint }} />)}
      </Animated.View>
      <View style={{ gap: 14 }}>
        {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']].map((r) => <View key={r[0]} style={{ flexDirection: 'row', gap: 22 }}>{r.map((d) => key(d, () => press(d)))}</View>)}
        <View style={{ flexDirection: 'row', gap: 22 }}>
          <View style={{ width: 72, height: 72 }} />
          {key('0', () => press('0'))}
          {key('', back, 'Delete digit', <Delete size={24} color={c.sub} />)}
        </View>
      </View>
      {footer}
    </View>
  );
}
