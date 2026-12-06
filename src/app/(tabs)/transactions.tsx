import React, { useMemo, useState } from 'react';
import { FlatList, View, TextInput, Text, ScrollView } from 'react-native';
import { Search, SlidersHorizontal, X } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Chip, IconButton, Sheet, Empty, Section, DateField, Field, Button, Segmented, ErrorState, Row } from '../../ui/kit';
import { TxnRow } from '../../ui/rows';
import { useData } from '../../state/useData';
import { HistoryFilter, listHistory, listGroups, listPeople, PAYMENT_METHODS, CATEGORIES, customCategories } from '../../db/repo';
import { parseAmount } from '../../core/money';
import { periodRange as period } from '../../core/id';
import { monthLabel } from '../../state/settings';

const PAGE = 50;
const TYPES = [
  { v: 'expense', l: 'Expenses' }, { v: 'settlement', l: 'Settlements' }, { v: 'refund', l: 'Refunds' },
  { v: 'lend', l: 'Lent' }, { v: 'borrow', l: 'Borrowed' }, { v: 'credit', l: 'Credit' }, { v: 'debit', l: 'Debit' }, { v: 'advance', l: 'Advance' }, { v: 'repayment', l: 'Repayments' },
];

type F = HistoryFilter & { period?: string; minS?: string; maxS?: string };
const toFilter = (f: F, q: string): HistoryFilter => {
  const p = f.period && f.period !== 'custom' ? period(f.period) : { from: f.from, to: f.to };
  return { ...f, ...p, q, min: f.minS ? parseAmount(f.minS) ?? undefined : undefined, max: f.maxS ? parseAmount(f.maxS) ?? undefined : undefined };
};

export default function TransactionsScreen() {
  const c = useTheme();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<F>({});
  // The sheet edits a draft; the list only changes on "Show results" (no re-query behind the sheet on every tap).
  const [d, setD] = useState<F>({});
  const [pages, setPages] = useState(1);
  const filter = useMemo(() => toFilter(f, q), [f, q]);
  const draftCount = useMemo(() => (open ? listHistory(toFilter(d, q), 100000, 0).length : 0), [open, d, q]);
  const { data, error, reload } = useData(() => listHistory(filter, PAGE * pages, 0), [filter, pages]);
  const opts = useData(() => ({ groups: listGroups(false).concat(listGroups(true)), people: listPeople(), cats: [...CATEGORIES.map((k) => ({ id: k.id, name: k.name })), ...customCategories().map((x) => ({ id: x, name: x }))] })).data;
  const active = ['source', 'status', 'period', 'direction', 'groupId', 'personId', 'minS', 'maxS'].filter((k) => (f as any)[k]).length + (f.types?.length ? 1 : 0) + (f.methods?.length ? 1 : 0) + (f.categories?.length ? 1 : 0);
  const set = (patch: Partial<F>) => { setPages(1); setF({ ...f, ...patch }); };
  const draft = (patch: Partial<F>) => setD({ ...d, ...patch });
  const openSheet = () => { setD(f); setOpen(true); };
  const apply = () => { setPages(1); setF(d); setOpen(false); };

  // Month headers for a readable timeline.
  const rows = useMemo(() => {
    const out: any[] = [];
    let last = '';
    for (const r of data ?? []) { const ym = r.date.slice(0, 7); if (ym !== last) { out.push({ header: monthLabel(ym) }); last = ym; } out.push(r); }
    return out;
  }, [data]);

  return (
    <Screen title="Transactions" back={false} large scroll={false}
      right={<View><IconButton icon={<SlidersHorizontal size={20} color={active ? '#fff' : c.text} />} tint={active ? c.primary : undefined} onPress={openSheet} label="Filters" />
        {active > 0 && <View style={{ position: 'absolute', top: -4, right: -4, backgroundColor: c.orange, borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{active}</Text></View>}</View>}>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12 }}>
          <Search size={18} color={c.faint} />
          <TextInput value={q} onChangeText={(t) => { setQ(t); setPages(1); }} placeholder="Search description, group or person" placeholderTextColor={c.faint} style={[type.body, { flex: 1, color: c.text, paddingVertical: 12 }]} accessibilityLabel="Search transactions" />
          {!!q && <IconButton icon={<X size={16} color={c.sub} />} onPress={() => setQ('')} label="Clear search" />}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: space.sm }}>
          <Chip label="All" selected={!f.source && !f.status} onPress={() => set({ source: undefined, status: undefined })} />
          <Chip label="Groups" selected={f.source === 'group'} onPress={() => set({ source: f.source === 'group' ? undefined : 'group' })} />
          <Chip label="Personal" selected={f.source === 'personal'} onPress={() => set({ source: f.source === 'personal' ? undefined : 'personal' })} />
          <Chip label="Pending" color={c.orange} selected={f.status === 'pending'} onPress={() => set({ status: f.status === 'pending' ? undefined : 'pending' })} />
          <Chip label="Settled" color={c.blue} selected={f.status === 'settled'} onPress={() => set({ status: f.status === 'settled' ? undefined : 'settled' })} />
          <Chip label="This month" selected={f.period === 'month'} onPress={() => set({ period: f.period === 'month' ? undefined : 'month' })} />
        </ScrollView>
      </View>
      {error ? <ErrorState message={error} onRetry={reload} /> : (
        <FlatList
          data={rows}
          keyExtractor={(r: any, i) => r.header ? 'h' + r.header + i : r.src + r.id}
          renderItem={({ item }: any) => item.header
            ? <Text style={[type.micro, { color: c.sub, paddingTop: space.md, paddingBottom: 2 }]}>{item.header}</Text>
            : <TxnRow r={item} />}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 40 }}
          onEndReachedThreshold={0.4}
          onEndReached={() => { if ((data?.length ?? 0) >= PAGE * pages) setPages(pages + 1); }}
          initialNumToRender={15}
          windowSize={7}
          ListEmptyComponent={<Empty art="list" title={active || q ? 'No matches' : 'No transactions yet'} body={active || q ? 'Try changing the filters or search.' : 'Expenses, settlements and personal loans will appear here.'} cta={active || q ? 'Clear filters' : undefined} onCta={() => { setF({}); setQ(''); }} />}
        />
      )}

      <Sheet visible={open} onClose={() => setOpen(false)} title="Filter transactions"
        footer={<Row><Button variant="secondary" title="Reset" onPress={() => setD({})} style={{ flex: 1 }} /><Button title={draftCount ? `Show ${draftCount} result${draftCount > 1 ? 's' : ''}` : 'No matches'} onPress={apply} style={{ flex: 1.4 }} /></Row>}>
        <Section title="Period">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[['', 'Any time'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['custom', 'Custom']].map(([v, l]) => <Chip key={v} label={l} selected={(d.period ?? '') === v} onPress={() => draft({ period: v || undefined })} />)}
          </View>
          {d.period === 'custom' && <Row><View style={{ flex: 1 }}><DateField label="From" value={d.from ?? null} optional onChange={(v) => draft({ from: v ?? undefined })} /></View><View style={{ flex: 1 }}><DateField label="To" value={d.to ?? null} optional onChange={(v) => draft({ to: v ?? undefined })} /></View></Row>}
        </Section>
        <Section title="Type">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TYPES.map((t) => <Chip key={t.v} label={t.l} selected={!!d.types?.includes(t.v)} onPress={() => draft({ types: d.types?.includes(t.v) ? d.types.filter((x) => x !== t.v) : [...(d.types ?? []), t.v] })} />)}
          </View>
        </Section>
        <Section title="Paid with">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PAYMENT_METHODS.map((m) => <Chip key={m} label={m} selected={!!d.methods?.includes(m)} onPress={() => draft({ methods: d.methods?.includes(m) ? d.methods.filter((x) => x !== m) : [...(d.methods ?? []), m] })} />)}
          </View>
        </Section>
        {!!opts?.cats && (
          <Section title="Category">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {opts.cats.map((k) => <Chip key={k.id} label={k.name} selected={!!d.categories?.includes(k.id)} onPress={() => draft({ categories: d.categories?.includes(k.id) ? d.categories.filter((x) => x !== k.id) : [...(d.categories ?? []), k.id] })} />)}
            </View>
          </Section>
        )}
        <Section title="Status">
          <Segmented value={d.status ?? 'all'} onChange={(v) => draft({ status: v === 'all' ? undefined : (v as any) })} options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'settled', label: 'Settled' }]} />
        </Section>
        <Section title="Personal ledger">
          <Segmented value={d.direction ?? 'all'} onChange={(v) => draft({ direction: v === 'all' ? undefined : (v as any) })} options={[{ value: 'all', label: 'All' }, { value: 'out', label: 'Lending' }, { value: 'in', label: 'Borrowing' }]} />
        </Section>
        {!!opts?.groups.length && (
          <Section title="Group">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{opts.groups.map((g) => <Chip key={g.id} label={g.name} color={g.color} selected={d.groupId === g.id} onPress={() => draft({ groupId: d.groupId === g.id ? undefined : g.id })} />)}</View>
          </Section>
        )}
        {!!opts?.people.length && (
          <Section title="Person">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{opts.people.map((p) => <Chip key={p.id} label={p.is_self ? 'You' : p.name} selected={d.personId === p.id} onPress={() => draft({ personId: d.personId === p.id ? undefined : p.id })} />)}</View>
          </Section>
        )}
        <Section title="Amount">
          <Row><View style={{ flex: 1 }}><Field label="Min" keyboardType="decimal-pad" value={d.minS ?? ''} onChangeText={(t) => draft({ minS: t })} /></View><View style={{ flex: 1 }}><Field label="Max" keyboardType="decimal-pad" value={d.maxS ?? ''} onChangeText={(t) => draft({ maxS: t })} /></View></Row>
        </Section>
      </Sheet>
    </Screen>
  );
}
