import React, { useState } from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Rect } from 'react-native-svg';
import { useTheme, type, space } from '../ui/theme';
import { Button, Field, Logo, Chip, act, Row } from '../ui/kit';
import { savePerson, getSelf } from '../db/repo';
import { useSettings } from '../state/settings';
import { BRAND } from '../config/brand';
import { CURRENCIES } from '../core/money';

const SLIDES = [
  { title: 'Split any expense in seconds', body: 'Equal, exact, percentage or shares — with anyone in a group. Only the people involved are charged.', art: 0 },
  { title: 'Groups stay separate', body: 'Trips, flatmates, office, family. Every group keeps its own balances and settlements.', art: 1 },
  { title: 'Private & fully offline', body: 'Your money data never leaves your phone unless you share it. No account, no internet needed.', art: 2 },
];

function Art({ i }: { i: number }) {
  const c = useTheme();
  return (
    <Svg width={220} height={170} viewBox="0 0 220 170">
      <Circle cx="110" cy="85" r="80" fill={c.primarySoft} />
      {i === 0 && <><Rect x="50" y="45" width="120" height="80" rx="18" fill={c.primary} /><Rect x="65" y="62" width="60" height="10" rx="5" fill="#fff" opacity={0.9} /><Rect x="65" y="82" width="90" height="26" rx="8" fill="#34D399" /></>}
      {i === 1 && <><Circle cx="80" cy="75" r="24" fill={c.primary} /><Circle cx="140" cy="75" r="24" fill="#34D399" /><Rect x="55" y="108" width="110" height="22" rx="11" fill={c.card} /></>}
      {i === 2 && <><Rect x="72" y="70" width="76" height="62" rx="14" fill={c.primary} /><Rect x="88" y="40" width="44" height="50" rx="22" fill="none" stroke={c.primary} strokeWidth={10} /><Circle cx="110" cy="100" r="8" fill="#fff" /></>}
    </Svg>
  );
}

export default function Onboarding() {
  const c = useTheme();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const finish = () => {
    const ok = act(() => {
      if (!getSelf()) savePerson({ name: name.trim() || 'Me', is_self: true });
      useSettings.getState().set('currency', currency);
      return true;
    });
    if (ok) router.replace('/');
  };
  const isSetup = step === SLIDES.length;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flex: 1, padding: space.xl, justifyContent: 'space-between' }}>
        <Row><Logo size={36} animate="intro" /><Text style={[type.heading, { color: c.text }]}>{BRAND.name}</Text></Row>
        {!isSetup ? (
          <Animated.View key={step} entering={FadeInRight.duration(300)} exiting={FadeOutLeft.duration(200)} style={{ alignItems: 'center', gap: space.lg }}>
            <Art i={SLIDES[step].art} />
            <Text style={[type.title, { color: c.text, textAlign: 'center' }]}>{SLIDES[step].title}</Text>
            <Text style={[type.body, { color: c.sub, textAlign: 'center', maxWidth: Math.min(360, width - 40) }]}>{SLIDES[step].body}</Text>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInRight.duration(300)} style={{ gap: space.lg }}>
            <Text style={[type.title, { color: c.text }]}>Let’s set you up</Text>
            <Text style={[type.body, { color: c.sub }]}>{BRAND.tagline}</Text>
            <Field label="Your name" placeholder="e.g. Chetan" value={name} onChangeText={setName} autoFocus maxLength={80} returnKeyType="done" onSubmitEditing={finish} />
            <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>Currency</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Object.keys(CURRENCIES).map((k) => <Chip key={k} label={`${CURRENCIES[k].symbol.trim()} ${k}`} selected={currency === k} onPress={() => setCurrency(k)} />)}
            </View>
          </Animated.View>
        )}
        <View style={{ gap: space.md }}>
          {!isSetup && <Row gap={6} style={{ justifyContent: 'center' }}>{SLIDES.map((_, i) => <View key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === step ? c.primary : c.border }} />)}</Row>}
          <Button title={isSetup ? 'Start using SplitMoney' : step === SLIDES.length - 1 ? 'Get started' : 'Next'} onPress={() => (isSetup ? finish() : setStep(step + 1))} />
          {!isSetup && <Button variant="ghost" title="Skip" onPress={() => setStep(SLIDES.length)} />}
        </View>
      </View>
    </SafeAreaView>
  );
}
