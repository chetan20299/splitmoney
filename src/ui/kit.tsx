import React, { ReactNode, useEffect, useState } from 'react';
import {
  View, Text, Pressable, TextInput, ScrollView, Modal, ActivityIndicator, StyleSheet,
  TextInputProps, ViewStyle, Image, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSpring, ZoomIn, FadeOut, SlideInDown } from 'react-native-reanimated';
import { router } from 'expo-router';
import Svg, { Circle, Rect } from 'react-native-svg';
import { Logo } from './logo';
import {
  ChevronLeft, Check, Users, Plane, Home, Briefcase, Building2, ShoppingBag, User, Sparkles, Utensils, Car, Heart, PartyPopper, GraduationCap, Calendar,
  ArrowDownLeft, ArrowUpRight, Handshake, RotateCcw, SlidersHorizontal, Receipt, Ban, ChevronRight, X, Info,
  Gift, Dumbbell, Bike, Bus, TrainFront, Mountain, Tent, TreePalm, Coffee, Pizza, Beer, Music, Gamepad2, Film, Camera, Dog, Baby, Cake,
  Trophy, BookOpen, Wallet, PiggyBank, Stethoscope, Wrench, Ship, Fuel, Hotel, Shirt,
} from './icons';
import { helpTopic } from '../config/help';
import { Interest, InterestPeriod, PERIOD_LABEL } from '../core/interest';
import { useTheme, type, space, radius, shadow } from './theme';
import { formatMoney, parseAmount, toInput, currencySymbol } from '../core/money';
import { fmtDate, useSettings } from '../state/settings';
import { create } from 'zustand';
import { UserError, PAYMENT_METHODS } from '../db/repo';
import { ImportError } from '../core/exchange';
import { isIOS } from '../services/files';

/* ---------------- icons ---------------- */
export const GROUP_ICONS: Record<string, any> = {
  users: Users, plane: Plane, home: Home, briefcase: Briefcase, office: Building2, shopping: ShoppingBag, user: User,
  sparkles: Sparkles, food: Utensils, car: Car, heart: Heart, party: PartyPopper, study: GraduationCap,
  // Added later: keys are stored on groups, so only ever append (older apps fall back to the people icon).
  hotel: Hotel, bus: Bus, train: TrainFront, ship: Ship, bike: Bike, fuel: Fuel, mountain: Mountain, tent: Tent, beach: TreePalm,
  coffee: Coffee, pizza: Pizza, drinks: Beer, cake: Cake, gift: Gift, music: Music, games: Gamepad2, movie: Film, camera: Camera,
  sports: Dumbbell, trophy: Trophy, books: BookOpen, baby: Baby, pet: Dog, health: Stethoscope, repair: Wrench, clothes: Shirt,
  wallet: Wallet, savings: PiggyBank,
};
export const GroupIcon = ({ name, color, size = 22 }: { name: string; color: string; size?: number }) => {
  const I = GROUP_ICONS[name] ?? Users;
  return <I size={size} color={color} strokeWidth={2.2} />;
};

export { Logo };

/* ---------------- toast / feedback ---------------- */
type ToastS = { msg: string | null; kind: 'success' | 'error'; n: number; show: (m: string, k?: 'success' | 'error') => void; hide: () => void };
export const useToast = create<ToastS>((set) => ({
  msg: null, kind: 'success', n: 0,
  show: (msg, kind = 'success') => set((s) => ({ msg, kind, n: s.n + 1 })),
  hide: () => set({ msg: null }),
}));

export function ToastHost() {
  const { msg, kind, n, hide } = useToast();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(hide, 2200);
    return () => clearTimeout(t);
  }, [n, msg, hide]);
  if (!msg) return null;
  return (
    <Animated.View key={n} entering={SlideInDown.springify().damping(18)} exiting={FadeOut} pointerEvents="none"
      style={[st.toast, { bottom: insets.bottom + 90, backgroundColor: c.dark ? '#1B2A47' : '#0F172A' }]}>
      <Animated.View entering={ZoomIn.delay(120)} style={[st.toastIcon, { backgroundColor: kind === 'success' ? '#10B981' : '#EF4444' }]}>
        {kind === 'success' ? <Check size={16} color="#fff" strokeWidth={3} /> : <Text style={{ color: '#fff', fontWeight: '800' }}>!</Text>}
      </Animated.View>
      <Text style={[type.bodyStrong, { color: '#fff', flex: 1 }]} numberOfLines={2}>{msg}</Text>
    </Animated.View>
  );
}

/** Run a data mutation: refresh screens, haptic + toast on success, friendly alert on failure. */
export function act<T>(fn: () => T, success?: string): T | undefined {
  try {
    const r = fn();
    useSettings.getState().bump();
    if (success) {
      buzz(12);
      useToast.getState().show(success);
    }
    return r;
  } catch (e) {
    showError(e);
    return undefined;
  }
}
export function showError(e: unknown) {
  buzz([30, 40, 30]);
  const known = e instanceof UserError || e instanceof ImportError;
  if (!known) console.warn(e);
  useDialog.getState().open({
    title: known ? 'Please check' : 'Something went wrong',
    message: known ? (e as Error).message : 'The action could not be completed. Your existing data is safe. Please try again.',
    buttons: [{ text: 'OK' }],
  });
}
export const confirm = (title: string, message: string, cta: string, onOk: () => void, destructive = true) =>
  useDialog.getState().open({ title, message, buttons: [{ text: 'Cancel', style: 'cancel' }, { text: cta, style: destructive ? 'destructive' : 'default', onPress: onOk }] });

/** Haptic feedback where the browser supports it (Android); silently nothing elsewhere. */
const buzz = (p: number | number[]) => { try { (globalThis as any).navigator?.vibrate?.(p); } catch {} };
export const tap = () => buzz(8);
/** Back if there is history (normal in-app flow), else Home (opened from a link, shortcut or fresh tab). */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/* ---------------- dialog (replaces native alerts) ---------------- */
type DialogButton = { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void };
type Dialog = { title: string; message: string; buttons: DialogButton[] };
export const useDialog = create<{ d: Dialog | null; open: (d: Dialog) => void; close: () => void }>((set) => ({
  d: null, open: (d) => set({ d }), close: () => set({ d: null }),
}));

export function DialogHost() {
  const { d, close } = useDialog();
  const c = useTheme();
  if (!d) return null;
  const cancel = d.buttons.find((b) => b.style === 'cancel');
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => { close(); cancel?.onPress?.(); }}>
      <View style={{ flex: 1, backgroundColor: 'rgba(2,6,23,0.5)', alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Animated.View entering={ZoomIn.duration(180)} accessibilityRole="alert" accessibilityLabel={d.title}
          style={{ width: '100%', maxWidth: 400, backgroundColor: c.card, borderRadius: radius.xl, padding: space.xl, gap: space.md, borderWidth: c.dark ? 1 : 0, borderColor: c.border }}>
          <Text style={[type.heading, { color: c.text }]}>{d.title}</Text>
          <Text style={[type.body, { color: c.sub }]}>{d.message}</Text>
          <View style={[st.row, { gap: space.sm, marginTop: space.sm }]}>
            {d.buttons.map((b) => (
              <Button key={b.text} title={b.text} style={{ flex: 1 }}
                variant={b.style === 'cancel' ? 'secondary' : b.style === 'destructive' ? 'danger' : 'primary'}
                onPress={() => { close(); b.onPress?.(); }} />
            ))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/* ---------------- layout ---------------- */
/** Top padding for fixed headers: extra room under an iPhone status bar/notch (and always on iOS, where Safari blurs the top edge). */
export const headerTop = (insetTop: number) => space.md + (insetTop || isIOS ? space.sm : 0);
export function Screen({ title, subtitle, back = true, right, children, footer, scroll = true, large = false, pad = true }: {
  title?: string; subtitle?: string; back?: boolean; right?: ReactNode; children: ReactNode; footer?: ReactNode; scroll?: boolean; large?: boolean; pad?: boolean;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView contentContainerStyle={{ padding: pad ? space.lg : 0, paddingBottom: footer ? 24 : 110, gap: space.lg }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {children}
    </ScrollView>
  ) : <View style={{ flex: 1 }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
      {(title || back) && (
        // Solid bar with extra room under the iPhone status bar/notch, so the system's edge blur only ever covers plain background.
        <View style={[st.header, { backgroundColor: c.bg, paddingTop: headerTop(insets.top), borderBottomWidth: StyleSheet.hairlineWidth, borderColor: large ? 'transparent' : c.border }]}>
          {back && (
            <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Go back"
              style={[st.iconBtn, { backgroundColor: c.card, borderColor: c.border }]}>
              <ChevronLeft size={22} color={c.text} />
            </Pressable>
          )}
          <View style={{ flex: 1, marginLeft: back ? space.md : 0 }}>
            {!!title && <Text style={[large ? type.title : type.heading, { color: c.text }]} numberOfLines={1} accessibilityRole="header">{title}</Text>}
            {!!subtitle && <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{subtitle}</Text>}
          </View>
          {right}
        </View>
      )}
      <View style={{ flex: 1 }}>
        {body}
        {footer && <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, backgroundColor: c.bg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>{footer}</SafeAreaView>}
      </View>
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, padded = true, delay = 0 }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; onPress?: () => void; padded?: boolean; delay?: number }) {
  const c = useTheme();
  const scale = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const base = [{ backgroundColor: c.card, borderRadius: radius.lg, padding: padded ? space.lg : 0, borderWidth: c.dark ? 1 : 0, borderColor: c.border }, shadow(c), style];
  if (!onPress) return <Animated.View entering={FadeInDown.delay(delay).duration(350)} style={base as any}>{children}</Animated.View>;
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(350)} style={a}>
      <Pressable onPress={onPress} onPressIn={() => scale.set(withSpring(0.98))} onPressOut={() => scale.set(withSpring(1))} style={base as any} accessibilityRole="button">
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <View style={st.row}>
        <Text style={[type.micro, { color: c.sub, flex: 1 }]} accessibilityRole="header">{title}</Text>
        {action && <Pressable onPress={onAction} hitSlop={10}><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>{action}</Text></Pressable>}
      </View>
      {children}
    </View>
  );
}

export const Row = ({ children, gap = space.sm, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) => <View style={[st.row, { gap }, style]}>{children}</View>;
export const T = ({ children, v = 'body', color, style, lines, center }: { children: ReactNode; v?: keyof typeof type; color?: string; style?: any; lines?: number; center?: boolean }) => {
  const c = useTheme();
  return <Text style={[type[v], { color: color ?? c.text }, center && { textAlign: 'center' }, style]} numberOfLines={lines}>{children}</Text>;
};

/* ---------------- buttons ---------------- */
export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, small, style }: {
  title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: ReactNode; loading?: boolean; disabled?: boolean; small?: boolean; style?: ViewStyle;
}) {
  const c = useTheme();
  const bg = { primary: c.primary, secondary: c.primarySoft, ghost: 'transparent', danger: c.redSoft }[variant];
  const fg = { primary: c.onPrimary, secondary: c.dark ? '#BFDBFE' : c.primary, ghost: c.primary, danger: c.red }[variant];
  const off = disabled || loading;
  const { width } = useWindowDimensions();
  const narrow = width < 380, tiny = width < 360; // iPhone SE / mini: tighter padding, and drop icons beside text at 320pt
  return (
    <Pressable onPress={() => { if (!off) { tap(); onPress(); } }} disabled={off} accessibilityRole="button" accessibilityLabel={title || undefined} accessibilityState={{ disabled: !!off }}
      style={({ pressed }) => [st.btn, { backgroundColor: bg, opacity: off ? 0.5 : pressed ? 0.85 : 1, minHeight: small ? 40 : 52, gap: narrow ? 6 : 8, paddingHorizontal: !title ? 0 : small ? 14 : narrow ? 12 : 20 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {(!tiny || !title) && icon}
          {!!title && <Text style={[small ? type.caption : type.bodyStrong, { color: fg, fontWeight: '700', flexShrink: 1 }, narrow && !small && { fontSize: 15 }]} numberOfLines={1}>{title}</Text>}
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, tint }: { icon: ReactNode; onPress: () => void; label: string; tint?: string }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [st.iconBtn, { backgroundColor: tint ?? c.card, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}>
      {icon}
    </Pressable>
  );
}

export function QuickAction({ icon, label, onPress, color }: { icon: ReactNode; label: string; onPress: () => void; color: string }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [{ alignItems: 'center', gap: 6, flex: 1, minWidth: 0, maxWidth: 80, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[{ width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: color + (c.dark ? '33' : '1A') }]}>{icon}</View>
      <Text style={[type.caption, { color: c.text, textAlign: 'center', fontSize: 12 }]} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- inputs ---------------- */
export function Field({ label, error, hint, ...p }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const c = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>{label}</Text>
      <TextInput placeholderTextColor={c.faint} {...p} accessibilityLabel={label}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[st.input, type.body, { color: c.text, backgroundColor: c.card, borderColor: error ? c.red : focus ? c.primary : c.border }, p.multiline && { minHeight: 120, maxHeight: 300, textAlignVertical: 'top', paddingTop: 12, lineHeight: 22 }, p.style]} />
      {!!error && <Text style={[type.caption, { color: c.red }]}>{error}</Text>}
      {!error && !!hint && <Text style={[type.caption, { color: c.faint }]}>{hint}</Text>}
    </View>
  );
}

/** Big centered amount entry. value/onChange in paise (null = empty/invalid). */
export function AmountInput({ value, onChange, currency, autoFocus, label = 'Amount' }: { value: number | null; onChange: (v: number | null) => void; currency: string; autoFocus?: boolean; label?: string }) {
  const c = useTheme();
  const [text, setText] = useState(value ? toInput(value) : '');
  const [prev, setPrev] = useState(value);
  if (value !== prev) { // external change (e.g. 'Full amount' chip): sync the text
    setPrev(value);
    if (value != null && parseAmount(text) !== value) setText(toInput(value));
  }
  const [focus, setFocus] = useState(false);
  const bad = text.length > 0 && parseAmount(text) == null;
  const size = text.length > 10 ? 26 : text.length > 7 ? 30 : 34; // long amounts shrink instead of leaving the card
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.sm, maxWidth: '100%' }}>
      <Text style={[type.micro, { color: c.sub }]}>{label}</Text>
      <View style={[st.row, { gap: 4, marginTop: 4, maxWidth: '100%', borderBottomWidth: 2, borderColor: focus ? c.primary : 'transparent', paddingHorizontal: 6 }]}>
        <Text style={[type.display, { color: c.sub, fontSize: size - 4 }]}>{currencySymbol(currency).trim()}</Text>
        <TextInput value={text} autoFocus={autoFocus} keyboardType="decimal-pad" inputMode="decimal" placeholder="0" placeholderTextColor={c.faint} accessibilityLabel={label}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          onChangeText={(t) => { const clean = t.replace(/[^0-9.]/g, ''); setText(clean); onChange(parseAmount(clean)); }}
          // Width follows the digits (an <input> is ~20 characters wide by default, which overflowed the card).
          style={[type.display, { fontSize: size, color: bad ? c.red : c.text, width: `${Math.max(text.length, 1) + 0.6}ch` as any, maxWidth: '100%', flexShrink: 1, minWidth: 0, paddingVertical: 4, textAlign: 'center' }]} maxLength={14} />
      </View>
      {bad && <Text style={[type.caption, { color: c.red }]}>Enter a valid amount (max 2 decimals)</Text>}
    </View>
  );
}

export function DateField({ label, value, onChange, optional }: { label: string; value: string | null; onChange: (v: string | null) => void; optional?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>{label}</Text>
      <Row>
        <View style={[st.input, st.row, { flex: 1, gap: 10, backgroundColor: c.card, borderColor: c.border }]}>
          <Calendar size={18} color={c.sub} />
          <Text style={[type.body, { color: value ? c.text : c.faint }]}>{value ? fmtDate(value) : 'Not set'}</Text>
          {/* Invisible native picker on top: the browser's own date UI (wheel on iOS, calendar on Android/desktop). */}
          <input type="date" aria-label={`${label}: ${value ? fmtDate(value) : 'not set'}`} value={value ?? ''}
            onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch {} }}
            onChange={(e) => { const v = e.currentTarget.value; if (v) onChange(v); else if (optional) onChange(null); }}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0, margin: 0, fontSize: 16 }} />
        </View>
        {optional && value && <Button small variant="ghost" title="Clear" onPress={() => onChange(null)} />}
      </Row>
    </View>
  );
}

export function Segmented<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const c = useTheme();
  return (
    <View style={[st.row, { backgroundColor: c.cardAlt, borderRadius: radius.md, padding: 4, gap: 4 }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => { tap(); onChange(o.value); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={[{ flex: 1, paddingVertical: 9, borderRadius: radius.sm, alignItems: 'center' }, on && { backgroundColor: c.card, ...shadow(c) }]}>
            <Text style={[type.caption, { color: on ? c.text : c.sub, fontWeight: on ? '700' : '500' }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, selected, onPress, icon, color }: { label: string; selected?: boolean; onPress?: () => void; icon?: ReactNode; color?: string }) {
  const c = useTheme();
  const tint = color ?? c.primary;
  return (
    <Pressable onPress={() => { tap(); onPress?.(); }} accessibilityRole="button" accessibilityState={{ selected: !!selected }}
      style={[st.chip, { backgroundColor: selected ? tint : c.card, borderColor: selected ? tint : c.border }]}>
      {icon}
      <Text style={[type.caption, { color: selected ? '#fff' : c.text, fontWeight: '600' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** "Paid with" picker: Cash, UPI, Card, Online… Tap again to clear. Shows an older/imported value too. */
export function MethodChips({ value, onChange, label = 'Paid with' }: { value: string | null; onChange: (v: string | null) => void; label?: string }) {
  const c = useTheme();
  const opts = value && !PAYMENT_METHODS.includes(value) ? [...PAYMENT_METHODS, value] : PAYMENT_METHODS;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {opts.map((m) => <Chip key={m} label={m} selected={value === m} onPress={() => onChange(value === m ? null : m)} />)}
      </View>
    </View>
  );
}

export function Toggle({ label, value, onChange, sub }: { label: string; value: boolean; onChange: (v: boolean) => void; sub?: string }) {
  const c = useTheme();
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => { x.value = withTiming(value ? 1 : 0, { duration: 160 }); }, [value, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 20 }] }));
  return (
    <Pressable onPress={() => { tap(); onChange(!value); }} style={[st.row, { gap: space.md, paddingVertical: 6 }]} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label}>
      <View style={{ flex: 1 }}>
        <Text style={[type.bodyStrong, { color: c.text }]}>{label}</Text>
        {sub && <Text style={[type.caption, { color: c.sub }]}>{sub}</Text>}
      </View>
      <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? c.primary : c.border }}>
        <Animated.View style={[{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }, knob]} />
      </View>
    </Pressable>
  );
}

/** Explanation of one help topic, with its examples. */
export function HelpBody({ id }: { id: string }) {
  const c = useTheme();
  const t = helpTopic(id);
  return (
    <View style={{ gap: space.md }}>
      {t.body.map((b, i) => <Text key={i} style={[type.body, { color: c.text }]}>{b}</Text>)}
      {!!t.examples?.length && (
        <View style={{ borderRadius: radius.md, backgroundColor: c.primarySoft, padding: space.md, gap: 6 }}>
          <Text style={[type.micro, { color: c.primary }]}>{t.examples.length > 1 ? 'Examples' : 'Example'}</Text>
          {t.examples.map((e, i) => <Text key={i} style={[type.caption, { color: c.text }]}>• {e}</Text>)}
        </View>
      )}
    </View>
  );
}

/** Small ⓘ that opens a sheet explaining a feature with examples. */
export function InfoButton({ topic }: { topic: string }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`How ${helpTopic(topic).title.toLowerCase()} works`}
        style={({ pressed }) => ({ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft, opacity: pressed ? 0.6 : 1 })}>
        <Info size={16} color={c.primary} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={helpTopic(topic).title} footer={<Button title="Got it" onPress={() => setOpen(false)} />}>
        <HelpBody id={topic} />
      </Sheet>
    </>
  );
}

/** Interest on/off, rate (up to 2 decimals), how often, and from which date. Off = null. */
export function InterestFields({ value, onChange, defaultFrom, sub }: { value: Interest | null; onChange: (v: Interest | null) => void; defaultFrom: string; sub?: string }) {
  const c = useTheme();
  const [rate, setRate] = useState(value ? toInput(value.rate) : '');
  const set = (p: Partial<Interest>) => onChange({ rate: value?.rate ?? 0, period: value?.period ?? 'month', from: value?.from ?? defaultFrom, ...p });
  return (
    <View style={{ gap: space.md }}>
      <View style={[st.row, { gap: space.sm }]}>
        <View style={{ flex: 1 }}><Toggle label="Add interest" sub={value ? undefined : sub ?? 'Off. Turn on to charge interest on what is pending.'} value={!!value} onChange={(on) => { if (on) { set({ rate: parseAmount(rate) ?? 0 }); } else onChange(null); }} /></View>
        <InfoButton topic="interest" />
      </View>
      {value && (
        <>
          <Field label="Interest rate (%)" placeholder="e.g. 1.5" keyboardType="decimal-pad" value={rate} maxLength={6}
            onChangeText={(t) => { const v = t.replace(/[^0-9.]/g, ''); setRate(v); set({ rate: parseAmount(v) ?? 0 }); }}
            error={rate && parseAmount(rate) == null ? 'Use up to 2 decimals, e.g. 1.25' : value.rate > 10000 ? 'At most 100%' : null} />
          <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>Added every</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(PERIOD_LABEL) as InterestPeriod[]).map((k) => <Chip key={k} label={PERIOD_LABEL[k]} selected={value.period === k} onPress={() => set({ period: k })} />)}
          </View>
          <DateField label="Interest starts from" value={value.from} onChange={(d) => d && set({ from: d })} />
        </>
      )}
    </View>
  );
}

/* ---------------- avatars / money / badges ---------------- */
const AV = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777', '#0891B2', '#DC2626', '#4F46E5'];
export const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
const hue = (s: string) => AV[[...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % AV.length];

export function Avatar({ name, uri, size = 40, ring }: { name: string; uri?: string | null; size?: number; ring?: string }) {
  const bg = hue(name);
  const border = ring ? { borderWidth: 2, borderColor: ring } : null;
  if (uri) return <Image source={{ uri }} style={[{ width: size, height: size, borderRadius: size / 2 }, border]} accessibilityIgnoresInvertColors />;
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg + '22', alignItems: 'center', justifyContent: 'center' }, border]}>
      <Text style={{ color: bg, fontWeight: '800', fontSize: size * 0.38 }} allowFontScaling={false}>{initials(name)}</Text>
    </View>
  );
}
export function AvatarStack({ names, max = 4, size = 28 }: { names: string[]; max?: number; size?: number }) {
  const c = useTheme();
  return (
    <View style={st.row}>
      {names.slice(0, max).map((n, i) => <View key={i} style={{ marginLeft: i ? -8 : 0, borderRadius: size / 2, backgroundColor: c.card }}><Avatar name={n} size={size} ring={c.card} /></View>)}
      {names.length > max && <Text style={[type.caption, { color: c.sub, marginLeft: 6 }]}>+{names.length - max}</Text>}
    </View>
  );
}

/** Amount text. Directional amounts (not neutral) are signed and bold: +green = coming to you, −red = you owe. */
export function Money({ v, currency, signed, size = 'amount', color, neutral }: { v: number; currency?: string; signed?: boolean; size?: keyof typeof type; color?: string; neutral?: boolean }) {
  const c = useTheme();
  const cur = currency ?? useSettings.getState().currency;
  const col = color ?? (neutral || v === 0 ? c.text : v > 0 ? c.green : c.red);
  return <Text style={[type[size], { color: col, fontVariant: ['tabular-nums'], fontWeight: '800' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{formatMoney(v, cur, { sign: signed ?? !neutral })}</Text>;
}

/** Signed balance: +green / −red, bold; zero shows a blue "Settled". */
export function Signed({ v, currency, size = 'amount', zero = 'Settled' }: { v: number; currency?: string; size?: keyof typeof type; zero?: string }) {
  const c = useTheme();
  if (v === 0) return <Text style={[type[size], { color: c.blue }]}>{zero}</Text>;
  return <Money v={v} currency={currency} size={size} />;
}

export type Status = 'settled' | 'pending' | 'overdue' | 'cancelled' | 'received' | 'owed';
export function Badge({ status, label }: { status: Status; label?: string }) {
  const c = useTheme();
  const m: Record<Status, [string, string, string]> = {
    settled: [c.blueSoft, c.blue, 'Settled'], pending: [c.orangeSoft, c.orange, 'Pending'], overdue: [c.redSoft, c.red, 'Overdue'],
    cancelled: [c.cardAlt, c.sub, 'Cancelled'], received: [c.greenSoft, c.green, 'You get'], owed: [c.redSoft, c.red, 'You owe'],
  };
  const [bg, fg, txt] = m[status];
  return <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' }}><Text style={[type.micro, { color: fg, fontSize: 10 }]}>{label ?? txt}</Text></View>;
}

export function Progress({ value, color }: { value: number; color?: string }) {
  const c = useTheme();
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 600 }); }, [value, w]);
  const a = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return <View style={{ height: 8, borderRadius: 4, backgroundColor: c.cardAlt, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}><Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: color ?? c.green }, a]} /></View>;
}

/* ---------------- hero / summary ---------------- */
export function Hero({ children, from, to }: { children: ReactNode; from?: string; to?: string }) {
  const c = useTheme();
  return (
    <Animated.View entering={FadeInDown.duration(400)} style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `linear-gradient(135deg, ${from ?? c.heroFrom}, ${to ?? c.heroTo})` }} />
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 300 160" preserveAspectRatio="xMaxYMin slice">
        <Circle cx="280" cy="0" r="90" fill="#FFFFFF" opacity={0.06} />
        <Circle cx="300" cy="140" r="60" fill="#FFFFFF" opacity={0.05} />
      </Svg>
      <View style={{ padding: space.xl, gap: space.md }}>{children}</View>
    </Animated.View>
  );
}
export function Stat({ label, v, currency, color, onDark, signed }: { label: string; v: number; currency?: string; color?: string; onDark?: boolean; signed?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
      <Text style={[type.caption, { color: onDark ? 'rgba(255,255,255,0.75)' : c.sub }]} numberOfLines={1}>{label}</Text>
      <Money v={v} currency={currency} size="heading" color={color ?? (onDark ? '#fff' : undefined)} neutral={!signed} signed={signed && v !== 0} />
    </View>
  );
}

/* ---------------- list rows ---------------- */
export function ListRow({ icon, title, sub, right, onPress, danger, chevron = true }: { icon?: ReactNode; title: string; sub?: string; right?: ReactNode; onPress?: () => void; danger?: boolean; chevron?: boolean }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress ? () => { tap(); onPress(); } : undefined} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [st.row, { gap: space.md, paddingVertical: 12, opacity: pressed ? 0.6 : 1, minHeight: 52 }]}>
      {icon && <View style={[st.rowIcon, { backgroundColor: danger ? c.redSoft : c.cardAlt }]}>{icon}</View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.bodyStrong, { color: danger ? c.red : c.text }]} numberOfLines={2}>{title}</Text>
        {!!sub && <Text style={[type.caption, { color: c.sub }]} numberOfLines={3}>{sub}</Text>}
      </View>
      {right}
      {onPress && chevron && !right && <ChevronRight size={18} color={c.faint} />}
    </Pressable>
  );
}
export const Divider = () => { const c = useTheme(); return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />; };

export function TxnIcon({ type: t, status, myNet, color }: { type: string; status: string; myNet: number; color?: string | null }) {
  const c = useTheme();
  let Ico: any = Receipt, fg = color ?? c.primary;
  if (status === 'cancelled') { Ico = Ban; fg = c.sub; }
  else if (t === 'settlement' || t === 'repayment') { Ico = Handshake; fg = c.blue; }
  else if (t === 'refund') { Ico = RotateCcw; fg = c.green; }
  else if (t === 'adjustment') { Ico = SlidersHorizontal; fg = c.sub; }
  else if (['lend', 'advance', 'debit', 'borrow', 'credit', 'custom'].includes(t)) { Ico = myNet >= 0 ? ArrowUpRight : ArrowDownLeft; fg = myNet >= 0 ? c.green : c.red; }
  return <View style={[st.rowIcon, { backgroundColor: fg + (c.dark ? '2A' : '18'), width: 44, height: 44, borderRadius: 14 }]}><Ico size={20} color={fg} /></View>;
}

/* ---------------- states ---------------- */
export function Empty({ title, body, cta, onCta, art = 'wallet' }: { title: string; body: string; cta?: string; onCta?: () => void; art?: 'wallet' | 'group' | 'list' | 'people' }) {
  const c = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(400)} style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.md }}>
      <Svg width={140} height={110} viewBox="0 0 140 110">
        <Circle cx="70" cy="58" r="50" fill={c.primarySoft} />
        {art === 'group' && <><Circle cx="52" cy="50" r="14" fill={c.primary} opacity={0.85} /><Circle cx="88" cy="50" r="14" fill="#34D399" /><Rect x="34" y="68" width="72" height="22" rx="11" fill={c.card} /></>}
        {art === 'people' && <><Circle cx="70" cy="46" r="16" fill={c.primary} /><Rect x="44" y="66" width="52" height="24" rx="12" fill={c.primary} opacity={0.6} /></>}
        {art === 'list' && [0, 1, 2].map((i) => <Rect key={i} x="36" y={30 + i * 20} width="68" height="12" rx="6" fill={i === 0 ? c.primary : c.card} />)}
        {art === 'wallet' && <><Rect x="34" y="36" width="72" height="48" rx="12" fill={c.primary} /><Rect x="80" y="52" width="30" height="16" rx="8" fill="#34D399" /></>}
      </Svg>
      <Text style={[type.heading, { color: c.text, textAlign: 'center' }]}>{title}</Text>
      <Text style={[type.body, { color: c.sub, textAlign: 'center' }]}>{body}</Text>
      {cta && onCta && <Button title={cta} onPress={onCta} style={{ marginTop: space.sm, alignSelf: 'stretch' }} />}
    </Animated.View>
  );
}

export function Loader({ label }: { label?: string }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, backgroundColor: c.bg }} accessibilityLabel={label ?? 'Loading'}>
      <Logo size={64} animate="spin" />
      {label && <Text style={[type.caption, { color: c.sub }]}>{label}</Text>}
    </View>
  );
}

export function Skeleton({ h = 72 }: { h?: number }) {
  const c = useTheme();
  const o = useSharedValue(0.5);
  useEffect(() => { o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true); }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height: h, borderRadius: radius.lg, backgroundColor: c.cardAlt }, a]} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <Empty title="Couldn't load this" body={message} cta={onRetry ? 'Try again' : undefined} onCta={onRetry} art="list" />;
}

/* ---------------- sheet ---------------- */
/** Bottom sheet. Never taller than the screen: the body scrolls and `footer` (actions) stays pinned and reachable. */
/** Height the on-screen keyboard covers. iOS Safari lays the keyboard over the page instead of resizing it. */
function useKeyboardInset() {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const on = () => setKb(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener('resize', on); vv.addEventListener('scroll', on); on();
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on); };
  }, []);
  return kb;
}

/** Bottom sheet. `tall` keeps a fixed height (lists that filter as you type); `sticky` pins the first child (a search box). */
export function Sheet({ visible, onClose, title, children, footer, tall, sticky }: { visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; tall?: boolean; sticky?: boolean }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const kb = useKeyboardInset();
  const maxH = kb > 0 ? height - kb - insets.top - 12 : Math.round(height * 0.88) - insets.top;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, minHeight: insets.top + 24, backgroundColor: 'rgba(2,6,23,0.45)' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingBottom: kb > 0 ? space.sm : insets.bottom + (footer ? 0 : space.lg), marginBottom: kb, [tall ? 'height' : 'maxHeight']: maxH }}>
        <View style={{ alignItems: 'center', paddingTop: 10 }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.border }} /></View>
        <View style={[st.row, { paddingLeft: space.xl, paddingRight: space.md, paddingTop: space.xs, gap: space.sm }]}>
          <Text style={[type.heading, { color: c.text, flex: 1 }]} numberOfLines={1}>{title}</Text>
          <IconButton icon={<X size={20} color={c.sub} />} onPress={onClose} label="Close sheet" />
        </View>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: space.xl, paddingTop: space.md, gap: space.lg }} keyboardShouldPersistTaps="handled" stickyHeaderIndices={sticky ? [0] : undefined}>{children}</ScrollView>
        {footer && <View style={{ paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>{footer}</View>}
      </View>
    </Modal>
  );
}

/** Simple picker in a sheet. */
export function PickerSheet<V extends string>({ visible, onClose, title, options, onPick }: { visible: boolean; onClose: () => void; title: string; options: { value: V; label: string; sub?: string; icon?: ReactNode }[]; onPick: (v: V) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View>{options.map((o, i) => (
        <View key={o.value}>{i > 0 && <Divider />}<ListRow icon={o.icon} title={o.label} sub={o.sub} onPress={() => { onPick(o.value); onClose(); }} /></View>
      ))}</View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 60 },
  iconBtn: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  btn: { borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  input: { borderWidth: 1.2, borderRadius: radius.md, paddingHorizontal: 14, minHeight: 50, paddingVertical: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1 },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  toast: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  toastIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
export const styles = st;
