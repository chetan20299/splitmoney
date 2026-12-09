// Any-currency money entry: amount in the currency it was paid in, converted to the record's currency at today's rate
// (downloaded once a day), a rate you can edit, or a rate you locked.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { ChevronDown, Lock, Pencil, Search, X, Check, ArrowLeftRight } from './icons';
import { useTheme, type, space, radius } from './theme';
import { AmountInput, Chip, Sheet, Toggle, Row, T, Divider, IconButton, InfoButton } from './kit';
import { currencyName, currencySymbol, allCurrencies, POPULAR_CURRENCIES, formatMoney } from '../core/money';
import { rateInfo, ensureRates, lockRate, convert, ratedCodes, listLocks, RateInfo } from '../services/rates';
import { getSetting, setSetting, Fx, exchangeCosts } from '../db/repo';
import { fmtDate } from '../state/settings';

/** "1 VND = ₹0.003281" style: up to 6 significant digits, no trailing zeros. */
export const fmtRate = (r: number) => String(Number(r.toPrecision(6)));
const parseRate = (s: string) => { const v = Number(s.replace(/,/g, '')); return /^\d*\.?\d+$/.test(s.replace(/,/g, '')) && v > 0 && v < 1e9 ? v : null; };

/* ---------------- picker ---------------- */
type Filter = 'popular' | 'all' | 'locked';
export function CurrencyPicker({ visible, onClose, value, onPick, base, title = 'Currency' }: { visible: boolean; onClose: () => void; value: string; onPick: (c: string) => void; base?: string; title?: string }) {
  const c = useTheme();
  // Rates only where an amount gets converted (base given); plain currency choices show just the currency.
  const ref = base;
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('popular');
  const [tick, setTick] = useState(0);
  useEffect(() => { if (visible && ref) ensureRates(ref).then(() => setTick((t) => t + 1)); }, [visible, ref]);
  const list = useMemo(() => {
    if (!visible) return [];
    const locked = new Set(listLocks().flatMap((l) => [l.from, l.to]));
    const codes = q.trim() || f === 'all' ? allCurrencies(ratedCodes(base ?? value) ?? undefined) : f === 'locked' ? [...locked].sort() : POPULAR_CURRENCIES;
    const n = q.trim().toLowerCase();
    return codes.filter((k) => !n || k.toLowerCase().includes(n) || currencyName(k).toLowerCase().includes(n));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick: re-read rates once they download
  }, [visible, q, f, base, value, tick]);
  const pick = (k: string) => { onPick(k); setQ(''); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose} title={title} tall sticky>
      <View style={{ backgroundColor: c.bg, gap: space.md, paddingBottom: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12 }}>
        <Search size={18} color={c.faint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search: dong, VND, dollar…" placeholderTextColor={c.faint} autoCorrect={false} accessibilityLabel="Search currencies"
          style={[type.body, { flex: 1, minWidth: 0, color: c.text, paddingVertical: 11 }]} />
        {!!q && <IconButton icon={<X size={16} color={c.sub} />} onPress={() => setQ('')} label="Clear search" />}
      </View>
      {!q && <Row style={{ flexWrap: 'wrap' }}>{([['popular', 'Popular'], ['all', 'All currencies'], ['locked', 'Locked rates']] as [Filter, string][]).map(([k, l]) => <Chip key={k} label={l} selected={f === k} onPress={() => setF(k)} />)}</Row>}
      </View>
      <View>
        {list.length === 0 && <T v="caption" color={c.sub} center>{f === 'locked' && !q ? 'No locked rates yet. Lock one from any amount entered in another currency.' : 'No currency matches.'}</T>}
        {list.map((k, i) => {
          const r = ref && k !== ref ? rateInfo(k, ref) : null;
          return (
            <View key={k}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => pick(k)} accessibilityRole="button" accessibilityLabel={`${currencyName(k)}, ${k}`} accessibilityState={{ selected: k === value }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ width: 44, height: 34, borderRadius: 10, backgroundColor: k === value ? c.primary : c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: k === value ? '#fff' : c.primary, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{currencySymbol(k).trim().slice(0, 4)}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{k} · {currencyName(k)}</Text>
                  {!!ref && <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{k === ref ? 'Same currency · no conversion' : r ? `1 ${k} = ${currencySymbol(ref).trim()}${fmtRate(r.rate)}${r.source === 'locked' ? ' · locked' : ''}` : 'Rate not downloaded yet'}</Text>}
                </View>
                {k === value && <Check size={18} color={c.primary} />}
              </Pressable>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

/** Currency button that opens the picker. */
export function CurrencyButton({ value, onChange, base, label }: { value: string; onChange: (c: string) => void; base?: string; label?: string }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const r = base && value !== base ? rateInfo(value, base) : null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label ?? 'Currency'}: ${currencyName(value)}. Change`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, opacity: pressed ? 0.7 : 1 })}>
        <Text style={[type.caption, { color: c.text, fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>{value} · {currencyName(value)}{r ? <Text style={{ color: c.sub, fontWeight: '500' }}>{`  ·  1 = ${currencySymbol(base!).trim()}${fmtRate(r.rate)}`}</Text> : null}</Text>
        <ChevronDown size={16} color={c.sub} />
      </Pressable>
      <CurrencyPicker visible={open} onClose={() => setOpen(false)} value={value} onPick={onChange} base={base} title={label} />
    </>
  );
}

/* ---------------- amount in any currency ---------------- */
export type MoneyIn = ReturnType<typeof useMoneyIn>;
/**
 * State for an amount entered in any currency and recorded in `target`.
 * remember: key to recall the last currency used there (e.g. a group on a trip abroad).
 */
export function useMoneyIn(target: string, init?: { amount: number | null; fx?: Fx | null }, remember?: string) {
  const start = init?.fx?.currency ?? (remember && !init ? getSetting('lastCur:' + remember) : null) ?? target;
  const [amount, setAmount] = useState<number | null>(init?.fx ? init.fx.amount : init?.amount ?? null);
  const [currency, setCurrencyState] = useState(start);
  const [manual, setManual] = useState<number | null>(init?.fx?.rate ?? null); // a rate typed by the user (or kept from an edited entry)
  const [tick, setTick] = useState(0); // bumped when new rates arrive or a lock changes
  const info: RateInfo | null = useMemo(() => rateInfo(currency, target), [currency, target, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [loaded, setLoaded] = useState('');
  const loading = currency !== target && loaded !== currency + target;
  useEffect(() => {
    if (currency === target) return;
    let alive = true;
    // Once a day: download today's rates for the record's currency, then use them (unless a rate was typed or locked).
    ensureRates(target).finally(() => { if (alive) { setTick((t) => t + 1); setLoaded(currency + target); } });
    return () => { alive = false; };
  }, [currency, target]);
  const same = currency === target;
  const rate = same ? 1 : manual ?? info?.rate ?? null;
  const conv = (v: number | null) => (v == null ? null : same ? v : rate ? convert(v, rate) : null);
  return {
    target, amount, setAmount, currency, rate, info, loading, manual, same, conv, converted: conv(amount),
    setCurrency: (c: string) => { setCurrencyState(c); setManual(null); if (remember) setSetting('lastCur:' + remember, c); },
    setRate: setManual, refresh: () => setTick((t) => t + 1),
    /** What to store with the entry: null when entered in the record's own currency. */
    fx: (fee?: number | null): Fx | null => (same || !amount || !rate ? null : { currency, amount, rate, ...(fee ? { fee } : {}) }),
  };
}

/** groupId: offers the real rate from that group's exchange notes (INR → USD → VND). */
export function CurrencyAmount({ m, label = 'Amount', autoFocus, groupId }: { m: MoneyIn; label?: string; autoFocus?: boolean; groupId?: string }) {
  const c = useTheme();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const mine = useMemo(() => (groupId && !m.same ? exchangeCosts(groupId).get(m.currency) ?? null : null), [groupId, m.same, m.currency]);
  const usingMine = !!mine && m.manual != null && Math.abs(m.manual / mine.rate - 1) < 1e-9;
  const locked = m.info?.source === 'locked' && m.manual == null;
  const status = usingMine ? `Your exchange rate · ${mine!.path.join(' → ')}` : m.manual != null ? 'Your rate' : !m.info ? (m.loading ? 'Getting today’s rate…' : 'No rate saved yet: enter one') : m.info.source === 'locked' ? 'Locked rate'
    : m.info.source === 'live' ? `Today’s rate${m.info.date ? ` · ${fmtDate(m.info.date)}` : ''}` : `Saved rate from ${fmtDate(m.info.date ?? '')} (offline)`;
  const startEdit = () => { setText(m.rate ? fmtRate(m.rate) : ''); setEditing(true); };
  const typed = parseRate(text);
  return (
    <View style={{ gap: space.sm }}>
      <AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} autoFocus={autoFocus} label={label} />
      <CurrencyButton value={m.currency} onChange={m.setCurrency} base={m.target} label="Paid in" />
      {!m.same && (
        <View style={{ borderRadius: radius.md, backgroundColor: c.primarySoft, padding: space.md, gap: 8, marginTop: 4 }} accessibilityLiveRegion="polite">
          <Row>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{m.rate ? `1 ${m.currency} = ${currencySymbol(m.target).trim()}${fmtRate(m.rate)}` : `1 ${m.currency} = ? ${m.target}`}</Text>
              <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{locked && <Lock size={11} color={c.sub} />} {status}{m.rate ? ` · ${currencySymbol(m.target).trim()}1 = ${currencySymbol(m.currency).trim()}${fmtRate(1 / m.rate)}` : ''}</Text>
            </View>
            <IconButton icon={<Pencil size={16} color={c.primary} />} onPress={startEdit} label="Change exchange rate" />
            <InfoButton topic="currency" />
          </Row>
          {editing && (
            <View style={{ gap: 8 }}>
              <Row>
                <Text style={[type.caption, { color: c.sub }]}>1 {m.currency} =</Text>
                <TextInput value={text} onChangeText={(t) => setText(t.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" inputMode="decimal" autoFocus accessibilityLabel={`Rate: ${m.target} for 1 ${m.currency}`}
                  style={[type.amount, { flex: 1, minWidth: 0, color: typed || !text ? c.text : c.red, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, backgroundColor: c.card, paddingHorizontal: 10, paddingVertical: 8 }]} />
                <Text style={[type.caption, { color: c.sub }]}>{m.target}</Text>
              </Row>
              <Row>
                <Chip label="Use this rate" selected onPress={() => { if (typed) { m.setRate(typed); setEditing(false); } }} />
                {m.manual != null && <Chip label="Back to today’s rate" onPress={() => { m.setRate(null); setEditing(false); }} />}
              </Row>
            </View>
          )}
          {!!mine && (
            <Pressable onPress={() => m.setRate(usingMine ? null : mine.rate)} accessibilityRole="switch" accessibilityState={{ checked: usingMine }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: usingMine ? c.primary : c.border, backgroundColor: usingMine ? c.card : 'transparent', opacity: pressed ? 0.7 : 1 })}>
              <ArrowLeftRight size={18} color={c.primary} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[type.bodyStrong, { color: c.text }]}>{usingMine ? 'Using your exchange rate' : 'Use your exchange rate'}</Text>
                <Text style={[type.caption, { color: c.sub }]}>1 {m.currency} = {currencySymbol(m.target).trim()}{fmtRate(mine.rate)} · {mine.path.join(' → ')} · what your money really cost</Text>
              </View>
              {usingMine && <Check size={18} color={c.primary} />}
            </Pressable>
          )}
          {!!m.rate && (
            <Toggle label="Lock this rate" sub={locked ? `Always used for ${m.currency} → ${m.target} until you unlock it` : 'Use this rate every time instead of the daily rate'}
              value={locked} onChange={(on) => { lockRate(m.currency, m.target, on ? m.rate : null); if (on) m.setRate(null); m.refresh(); }} />
          )}
          <Row>
            <Text style={[type.caption, { color: c.sub, flex: 1 }]}>Recorded as</Text>
            <Text style={[type.amount, { color: c.text }]}>{m.converted != null ? formatMoney(m.converted, m.target) : '—'}</Text>
          </Row>
        </View>
      )}
    </View>
  );
}
