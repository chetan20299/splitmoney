import React, { useEffect, useRef, useState } from 'react';
import { AppState, View, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { openStore, onPersistError, flushed } from '../db/store';
import { getSelf, dueReminders, snoozeDue } from '../db/repo';
import { useSettings, fmtDate } from '../state/settings';
import { useTheme, type, space } from '../ui/theme';
import { Button, Logo, ToastHost, DialogHost, showError, useDialog } from '../ui/kit';
import { unlock } from '../services/lock';
import { PdfHost } from '../ui/pdfSheet';
import { ensureRates } from '../services/rates';
import { warmPdf } from '../services/pdfFile';
import { BRAND } from '../config/brand';
import { formatMoney } from '../core/money';

// Load the local database from IndexedDB once, before any screen reads it.
let boot: Promise<void> | null = null;
const start = () => (boot ??= openStore().then(() => {
  useSettings.getState().load();
  ensureRates(useSettings.getState().currency).then(() => useSettings.getState().bump(), () => {}); // today's rates for Home totals across currencies (once a day)
  onPersistError((e) => { console.warn(e); showError(new Error('save failed')); });
  if ('serviceWorker' in navigator && !__DEV__) {
    const updating = !!navigator.serviceWorker.controller; // false on the very first install
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    // A new version took over. Your data is untouched (it lives in IndexedDB, not in the app cache), but this page still
    // runs the old code: reload quietly the next time the app goes to the background, after pending saves are written.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!updating) return;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushed().finally(() => location.reload()); });
    });
  }
}));

export default function Root() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    // The launch screen in index.html is already showing; let its intro play out (≥0.6s from page start), no longer.
    Promise.all([start(), new Promise((r) => setTimeout(r, Math.max(0, 600 - performance.now())))])
      .then(() => alive && setState('ready'))
      .catch((e) => { console.warn(e); if (alive) setState('error'); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { if (state !== 'loading') hideLaunchScreen(); }, [state]);
  return (
    <SafeAreaProvider>
      {state === 'ready' ? <App /> : state === 'error' ? <Splash error /> : null}
    </SafeAreaProvider>
  );
}

/** Fade out the HTML launch screen (index.html) once the first app screen is ready underneath it. */
function hideLaunchScreen() {
  const el = document.getElementById('splash');
  if (!el) return;
  requestAnimationFrame(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); });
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
  const lockedRef = useRef(locked);
  useEffect(() => { lockedRef.current = locked; }, [locked]);
  const ask = () => { if (!lockedRef.current) askDue(); }; // never over the lock screen

  // Browser chrome, iOS status bar area and overscroll follow the app theme.
  useEffect(() => {
    document.documentElement.style.setProperty('--bg', c.bg);
    document.documentElement.setAttribute('data-bg', c.dark ? 'dark' : 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c.bg);
    try { localStorage.setItem('sm-bg', c.bg); } catch {} // next launch paints this colour on the first frame
  }, [c.bg, c.dark]);

  // Get the PDF engine and fonts ready while the user is idle, so reports open instantly.
  useEffect(() => { const t = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => warmPdf()), 2500); return () => clearTimeout(t); }, []);

  // First run → onboarding.
  useEffect(() => { if (!getSelf()) router.replace('/onboarding'); }, []);

  // Re-lock after 60s in background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') bg.current = Date.now();
      if (s === 'active' && useSettings.getState().appLock && Date.now() - bg.current > 60_000) setLocked(true);
      if (s === 'active') setTimeout(ask, 1200);
    });
    const t = setTimeout(ask, 1800);
    return () => { sub.remove(); clearTimeout(t); };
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
      <PdfHost />
      <DialogHost />
      {locked && <LockScreen onUnlock={() => { setLocked(false); setTimeout(askDue, 600); }} />}
    </View>
  );
}

/** The day you expected money has come: ask whether it arrived (one at a time; each answer waits until tomorrow). */
function askDue() {
  if (useDialog.getState().d || !getSelf() || document.visibilityState === 'hidden') return;
  const d = dueReminders()[0];
  if (!d) return;
  const total = formatMoney(d.amount + d.interest, d.currency ?? useSettings.getState().currency);
  const later = () => snoozeDue(d.key);
  useDialog.getState().open({
    title: `Did ${d.name} pay you?`,
    message: `${total}${d.groupName ? ` in ${d.groupName}` : ''} was expected by ${fmtDate(d.date)}${d.interest ? ' (interest included)' : ''}. Has it come in?`,
    buttons: [
      { text: 'Later', style: 'cancel', onPress: later },
      { text: 'Not yet', style: 'cancel', onPress: () => { later(); router.push(d.loanId ? { pathname: '/remind', params: { loanId: d.loanId } } : { pathname: '/remind', params: { groupId: d.groupId!, personId: d.personId } }); } },
      { text: 'Received', onPress: () => { later(); router.push(d.loanId ? `/loan/${d.loanId}` : { pathname: '/settle', params: { groupId: d.groupId!, from: d.personId } }); } },
    ],
  });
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
