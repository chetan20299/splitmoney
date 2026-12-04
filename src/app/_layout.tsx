import React, { useEffect, useRef, useState } from 'react';
import { AppState, View, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { openStore, onPersistError } from '../db/store';
import { getSelf } from '../db/repo';
import { useSettings } from '../state/settings';
import { useTheme, type, space } from '../ui/theme';
import { Button, Logo, ToastHost, DialogHost, showError } from '../ui/kit';
import { unlock } from '../services/lock';
import { BRAND } from '../config/brand';

// Load the local database from IndexedDB once, before any screen reads it.
let boot: Promise<void> | null = null;
const start = () => (boot ??= openStore().then(() => {
  useSettings.getState().load();
  onPersistError((e) => { console.warn(e); showError(new Error('save failed')); });
  if ('serviceWorker' in navigator && !__DEV__) navigator.serviceWorker.register('/sw.js').catch(() => {});
}));

export default function Root() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    // Keep the intro animation on screen briefly so launch feels deliberate rather than flickery.
    Promise.all([start(), new Promise((r) => setTimeout(r, 650))])
      .then(() => alive && setState('ready'))
      .catch((e) => { console.warn(e); if (alive) setState('error'); });
    return () => { alive = false; };
  }, []);
  return (
    <SafeAreaProvider>
      {state === 'ready' ? <App /> : <Splash error={state === 'error'} />}
    </SafeAreaProvider>
  );
}

function Splash({ error }: { error: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: c.bg }}>
      <Logo size={88} animate="intro" />
      <Text style={[type.title, { color: c.text }]}>{BRAND.name}</Text>
      {error && <Text style={[type.body, { color: c.sub, textAlign: 'center' }]}>SplitMoney could not open its local database. If you are in private browsing, switch to a normal window. Your data has not been changed.</Text>}
    </View>
  );
}

function App() {
  const c = useTheme();
  const appLock = useSettings((s) => s.appLock);
  const [locked, setLocked] = useState(appLock);
  const bg = useRef(0);

  // Browser chrome, iOS status bar area and overscroll follow the app theme.
  useEffect(() => {
    document.documentElement.style.backgroundColor = c.bg;
    document.body.style.backgroundColor = c.bg;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c.bg);
  }, [c.bg]);

  // First run → onboarding.
  useEffect(() => { if (!getSelf()) router.replace('/onboarding'); }, []);

  // Re-lock after 60s in background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') bg.current = Date.now();
      if (s === 'active' && useSettings.getState().appLock && Date.now() - bg.current > 60_000) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="expense" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="settle" options={{ animation: 'slide_from_bottom' }} />
      </Stack>
      <ToastHost />
      <DialogHost />
      {locked && <LockScreen onUnlock={() => setLocked(false)} />}
    </View>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const c = useTheme();
  const [err, setErr] = useState<string | null>(null);
  const tryUnlock = () => unlock().then((ok) => (ok ? onUnlock() : setErr('Not unlocked. Tap Unlock to try again.')));
  useEffect(() => { tryUnlock(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ position: 'absolute', inset: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xxl } as any}>
      <Logo size={72} animate="intro" />
      <Text style={[type.title, { color: c.text }]}>{BRAND.name} is locked</Text>
      {err && <Text style={[type.caption, { color: c.sub }]}>{err}</Text>}
      <Button title="Unlock" onPress={tryUnlock} style={{ alignSelf: 'stretch' }} />
    </View>
  );
}
