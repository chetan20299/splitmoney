// My Spends: your own day-to-day spending, by day / week / month, with charts. Completely separate from groups
// (shared bills) and Personal (money lent or borrowed): nothing here changes any balance.
import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Plus, ChevronLeft, ChevronRight, Search, X } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Hero, Stat, Segmented, Card, Section, Row, Empty, Button, IconButton, Chip, Divider, InfoButton } from '../../ui/kit';
import { ListCard } from '../../ui/rows';
import { TimeBars, CategoryBars } from '../../ui/charts';
import { useData } from '../../state/useData';
import { useSettings, fmtDate, monthLabel } from '../../state/settings';
import * as R from '../../db/repo';
import { formatMoney, sum } from '../../core/money';
import { periodOf, daysOf, today } from '../../core/id';
import { daysBetween } from '../../core/interest';

type View_ = 'day' | 'week' | 'month';
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const wd = (ymd: string) => WD[new Date(ymd + 'T00:00:00').getDay()];

export default function SpendsScreen() {
  const c = useTheme();
  const home = useSettings((s) => s.currency);
  const [view, setView] = useState<View_>('month');
  const [offset, setOffset] = useState(0);
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(40);
  const range = useMemo(() => periodOf(view, offset), [view, offset]);
  const prevRange = useMemo(() => periodOf(view, offset - 1), [view, offset]);
  const { data } = useData(() => ({ items: R.listSpends(range.from, range.to), prev: R.listSpends(prevRange.from, prevRange.to) }), [range, prevRange]);
  const m = (v: number) => formatMoney(v, home);
  const amt = (x: R.Spend) => R.spendIn(x, home);

  const items = data?.items ?? [];
  const total = sum(items.map(amt)), prevTotal = sum((data?.prev ?? []).map(amt));
  const cats = useMemo(() => {
    const by = new Map<string, number>();
    for (const x of items) { const k = x.category ?? 'other'; by.set(k, (by.get(k) ?? 0) + amt(x)); }
    return [...by].map(([id, v]) => ({ id, name: R.categoryName(id) || 'Other', v })).sort((a, b) => b.v - a.v);
  }, [items, home]); // eslint-disable-line react-hooks/exhaustive-deps
  const bars = useMemo(() => view === 'day' ? [] : daysOf(range.from, range.to).map((d) => ({
    key: d, label: view === 'week' ? wd(d).slice(0, 2) : String(Number(d.slice(8))), full: `${wd(d)}, ${fmtDate(d)}`,
    v: sum(items.filter((x) => x.date === d).map(amt)),
  })), [items, view, range, home]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const list = items.filter((x) => (!cat || (x.category ?? 'other') === cat) && (!needle || (x.note ?? '').toLowerCase().includes(needle) || R.categoryName(x.category).toLowerCase().includes(needle) || (x.method ?? '').toLowerCase().includes(needle)));
  const days = Math.max(1, daysBetween(range.from, range.to < today() ? range.to : today()) + 1);
  const change = prevTotal ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  const title = view === 'day' ? (offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : `${wd(range.from)}, ${fmtDate(range.from)}`)
    : view === 'week' ? (offset === 0 ? 'This week' : offset === -1 ? 'Last week' : `${fmtDate(range.from)} – ${fmtDate(range.to)}`)
      : offset === 0 ? 'This month' : monthLabel(range.from.slice(0, 7));
  const period = { day: 'day', week: 'week', month: 'month' }[view];
  /** Tap a day on the chart: show that day (same as stepping to it in Daily). */
  const openDay = (d: string) => { setView('day'); setOffset(-daysBetween(d, today())); setCat(null); setShown(40); };
  const byDay = useMemo(() => {
    const g = new Map<string, R.Spend[]>();
    for (const x of list.slice(0, shown)) (g.get(x.date) ?? g.set(x.date, []).get(x.date)!).push(x);
    return [...g];
  }, [list, shown]);

  return (
    <Screen title="My Spends" back={false} large
      right={<InfoButton topic="spends" />}>
      <Segmented value={view} onChange={(v) => { setView(v); setOffset(0); setCat(null); setShown(40); }} options={[{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} />

      <Hero from="#3B0764" to="#7C3AED">
        <Row>
          <IconButton icon={<ChevronLeft size={20} color="#fff" />} tint="rgba(255,255,255,0.16)" onPress={() => { setOffset(offset - 1); setShown(40); }} label={`Previous ${period}`} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[type.micro, { color: 'rgba(255,255,255,0.8)' }]}>{title}</Text>
            <Text style={[type.display, { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>{m(total)}</Text>
          </View>
          <IconButton icon={<ChevronRight size={20} color={offset < 0 ? '#fff' : 'rgba(255,255,255,0.3)'} />} tint="rgba(255,255,255,0.16)" onPress={() => offset < 0 && (setOffset(offset + 1), setShown(40))} label={`Next ${period}`} />
        </Row>
        <Row gap={space.lg}>
          {view !== 'day' && <Stat label="Per day" v={Math.round(total / days)} currency={home} onDark />}
          <Stat label={`Last ${period}`} v={prevTotal} currency={home} onDark />
        </Row>
        <Text style={[type.caption, { color: 'rgba(255,255,255,0.85)' }]}>
          {items.length} entr{items.length === 1 ? 'y' : 'ies'}{change != null && total ? ` · ${change === 0 ? 'same as' : `${Math.abs(change)}% ${change > 0 ? 'more than' : 'less than'}`} last ${period}` : ''}
        </Text>
      </Hero>
      <Button title="Add spend" icon={<Plus size={18} color="#fff" />} onPress={() => router.push('/spend')} />

      {items.length === 0 ? (
        <Empty art="wallet" title={`Nothing spent ${view === 'day' ? 'this day' : `this ${period}`}`} body="Track your own day-to-day spending here: food, fuel, shopping, bills. It stays separate from groups and Personal." />
      ) : (
        <>
          {view !== 'day' && (
            <Section title={view === 'week' ? 'Day by day' : 'Each day this month'}>
              <Card><TimeBars key={range.from} data={bars} fmt={m} scroll={view === 'month'} today={today()} onOpen={openDay} /></Card>
            </Section>
          )}
          <Section title="By category" action={cat ? 'Show all' : undefined} onAction={() => setCat(null)}>
            <Card><CategoryBars data={cats} fmt={m} selected={cat} onPick={(id) => { setCat(cat === id ? null : id); setShown(40); }} /></Card>
          </Section>

          <Section title={cat ? `${R.categoryName(cat) || 'Other'} · ${list.length}` : `Entries · ${list.length}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12 }}>
              <Search size={18} color={c.faint} />
              <TextInput value={q} onChangeText={(t) => { setQ(t); setShown(40); }} placeholder="Search notes, category, payment" placeholderTextColor={c.faint} accessibilityLabel="Search spends" style={[type.body, { flex: 1, minWidth: 0, color: c.text, paddingVertical: 11 }]} />
              {!!q && <IconButton icon={<X size={16} color={c.sub} />} onPress={() => setQ('')} label="Clear search" />}
            </View>
            {cats.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map((k) => <Chip key={k.id} label={k.name} selected={cat === k.id} onPress={() => setCat(cat === k.id ? null : k.id)} />)}</View>}
            {list.length === 0 ? <Empty art="list" title="No matches" body="Try another search or category." cta="Clear" onCta={() => { setQ(''); setCat(null); }} /> : byDay.map(([d, xs]) => (
              <View key={d} style={{ gap: 6 }}>
                <Row><Text style={[type.micro, { color: c.sub, flex: 1 }]}>{d === today() ? 'Today' : `${wd(d)}, ${fmtDate(d)}`}</Text><Text style={[type.caption, { color: c.sub, fontWeight: '700' }]}>{m(sum(xs.map(amt)))}</Text></Row>
                <ListCard>
                  {xs.map((x, i) => (
                    <View key={x.id}>
                      {i > 0 && <Divider />}
                      <Pressable onPress={() => router.push({ pathname: '/spend', params: { id: x.id } })} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11, opacity: pressed ? 0.6 : 1 })}>
                        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={{ color: c.primary, fontWeight: '800' }}>{(R.categoryName(x.category) || 'O').slice(0, 1).toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{x.note || R.categoryName(x.category) || 'Spend'}</Text>
                          <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{[R.categoryName(x.category) || 'Other', x.method, R.fxLabel(x.fx)].filter(Boolean).join(' · ')}</Text>
                        </View>
                        <Text style={[type.amount, { color: c.red }]} numberOfLines={1}>−{formatMoney(x.amount, x.currency)}</Text>
                      </Pressable>
                    </View>
                  ))}
                </ListCard>
              </View>
            ))}
            {list.length > shown && <Button variant="secondary" title={`Show more (${list.length - shown})`} onPress={() => setShown(shown + 60)} />}
          </Section>
        </>
      )}
    </Screen>
  );
}
