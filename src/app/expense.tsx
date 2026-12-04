import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Check } from '../ui/icons';
import { useTheme, type, space, radius } from '../ui/theme';
import { Screen, Card, Section, Chip, AmountInput, Field, DateField, Segmented, Avatar, Row, Button, act, GroupIcon, Empty, T, goBack } from '../ui/kit';
import * as R from '../db/repo';
import { computeSplit, buildShares, SplitMode, Alloc } from '../core/split';
import { formatMoney, parseAmount, toInput, sum } from '../core/money';
import { newId, today } from '../core/id';
import { useSettings } from '../state/settings';

const METHODS = ['Cash', 'UPI', 'Card', 'Bank', 'Other'];
const MODE_HINT: Record<SplitMode, string> = { equal: 'Everyone pays the same', exact: 'Enter each amount', percent: 'Enter each %', shares: 'e.g. 2 shares vs 1 share' };

function Step({ n, title, children, right }: { n: number; title: string; children: React.ReactNode; right?: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Row>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{n}</Text></View>
        <Text style={[type.micro, { color: c.sub, flex: 1 }]}>{title}</Text>
        {right}
      </Row>
      {children}
    </View>
  );
}

export default function ExpenseScreen() {
  const c = useTheme();
  const p = useLocalSearchParams<{ id?: string; groupId?: string; kind?: string }>();
  const editing = p.id ? R.getTxn(p.id) : undefined;
  const editShares = useMemo(() => (p.id ? R.getShares(p.id) : []), [p.id]);
  const groups = useMemo(() => R.listGroups(false), []);
  const lastGroup = useSettings((s) => s.lastGroupId);
  const self = R.getSelf();
  const kind: 'expense' | 'refund' = (editing?.kind as any) === 'refund' || p.kind === 'refund' ? 'refund' : 'expense';

  const [txnId] = useState(p.id ?? newId()); // idempotency key: double-taps can't create duplicates
  const initialGroup = editing?.group_id ?? p.groupId ?? (groups.some((g) => g.id === lastGroup) ? lastGroup! : groups[0]?.id);
  const [groupId, setGroupId] = useState<string | undefined>(initialGroup);
  const group = groupId ? R.getGroup(groupId) : undefined;
  const members = useMemo(() => (groupId ? R.groupMembers(groupId) : []), [groupId]);
  const categories = R.CATEGORIES;

  const [amount, setAmount] = useState<number | null>(editing?.amount ?? null);
  const [description, setDescription] = useState(editing?.description ?? '');
  const [category, setCategory] = useState(editing?.category ?? 'food');
  const [date, setDate] = useState(editing?.date ?? today());
  const [method, setMethod] = useState<string | null>(editing?.payment_method ?? null);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const initPayers = editShares.filter((s) => s.paid > 0);
  const [multiPay, setMultiPay] = useState(initPayers.length > 1);
  const [payer, setPayer] = useState<string | undefined>(initPayers[0]?.personId ?? self?.id);
  const [payAmts, setPayAmts] = useState<Record<string, string>>(Object.fromEntries(initPayers.map((s) => [s.personId, toInput(s.paid)])));
  const [mode, setMode] = useState<SplitMode>(editing?.split_mode ?? 'equal');
  const [parts, setParts] = useState<string[]>(() => editShares.length ? editShares.filter((s) => s.owed > 0).map((s) => s.personId) : initialGroup ? R.groupMembers(initialGroup).map((m) => m.id) : []);
  const [inputs, setInputs] = useState<Record<string, string>>(() => Object.fromEntries(editShares.filter((s) => s.owed > 0).map((s) => [s.personId,
    editing?.split_mode === 'exact' ? toInput(s.owed) : editing?.split_mode === 'percent' ? toInput(s.input ?? 0) : String(s.input ?? 1)])));
  const [saving, setSaving] = useState(false);

  // Switching group: default participants = everyone in that group.
  const switchGroup = (gid: string) => {
    setGroupId(gid);
    const ms = R.groupMembers(gid);
    setParts(ms.map((m) => m.id));
    if (!ms.some((m) => m.id === payer)) setPayer(self && ms.some((m) => m.id === self.id) ? self.id : ms[0]?.id);
    setPayAmts({});
  };

  const nameOf = (id: string) => (id === self?.id ? 'You' : members.find((m) => m.id === id)?.name ?? '?');
  const toggle = (id: string) => setParts((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...members.map((m) => m.id).filter((m) => x.includes(m) || m === id)]));

  const currency = group?.currency;
  const calc = ((): { allocs?: Alloc[]; payers?: Alloc[]; error?: string; left?: number } => {
    if (!amount) return { error: 'Enter an amount' };
    if (!parts.length) return { error: 'Select who shares this' };
    let payers: Alloc[];
    if (multiPay) {
      payers = Object.entries(payAmts).map(([personId, v]) => ({ personId, amount: parseAmount(v) ?? -1 })).filter((x) => x.amount !== 0);
      if (payers.some((x) => x.amount < 0)) return { error: 'Check the paid amounts' };
      const left = amount - sum(payers.map((x) => x.amount));
      if (left !== 0) return { error: left > 0 ? `${formatMoney(left, currency)} of the payment is unassigned` : `Payments exceed total by ${formatMoney(-left, currency)}` };
    } else {
      if (!payer) return { error: 'Select who paid' };
      payers = [{ personId: payer, amount }];
    }
    const val = (id: string) => {
      const s = inputs[id] ?? '';
      if (mode === 'shares') return /^\d{1,4}$/.test(s) ? Number(s) : s === '' ? 1 : -1;
      return parseAmount(s) ?? (s === '' ? 0 : -1);
    };
    const vals = parts.map((personId) => ({ personId, value: val(personId) }));
    if (vals.some((v) => v.value < 0)) return { error: 'Check the values you entered', payers };
    try {
      if (mode === 'exact') { const left = amount - sum(vals.map((v) => v.value)); if (left) return { error: left > 0 ? `${formatMoney(left, currency)} left to assign` : `Over by ${formatMoney(-left, currency)}`, payers, left }; }
      if (mode === 'percent') { const left = 10000 - sum(vals.map((v) => v.value)); if (left) return { error: left > 0 ? `${toInput(left)}% left to assign` : `Over by ${toInput(-left)}%`, payers }; }
      return { allocs: computeSplit(amount, mode, vals), payers };
    } catch (e: any) { return { error: e.message, payers }; }
  })();

  const save = () => {
    if (!groupId || !calc.allocs || !calc.payers || saving) return;
    setSaving(true);
    const inputFor = (id: string) => (mode === 'equal' ? null : mode === 'shares' ? Number(inputs[id] || 1) : parseAmount(inputs[id] ?? '') ?? 0);
    const shares = buildShares(calc.payers, calc.allocs).map((s) => ({ ...s, input: parts.includes(s.personId) ? inputFor(s.personId) : null }));
    const r = act(() => R.saveTxn({ id: txnId, groupId, kind, description: description.trim() || (kind === 'refund' ? 'Refund' : categories.find((x) => x.id === category)?.name ?? 'Expense'),
      notes, amount: amount!, splitMode: mode, category, paymentMethod: method, date, shares }, { isNew: !editing }), editing ? 'Expense updated' : kind === 'refund' ? 'Refund recorded' : 'Expense added');
    setSaving(false);
    if (r) { useSettings.getState().set('lastGroupId', groupId); goBack(); }
  };

  if (!groups.length && !editing) return <Screen title="Split expense"><Empty art="group" title="Create a group first" body="Expenses live inside groups so balances never mix." cta="Create group" onCta={() => router.replace({ pathname: '/group/edit', params: { hint: 'expense' } })} /></Screen>;

  const myShare = self && calc.allocs ? (calc.allocs.find((a) => a.personId === self.id)?.amount ?? 0) : 0;
  const myPaid = self && calc.payers ? sum(calc.payers.filter((x) => x.personId === self.id).map((x) => x.amount)) : 0;
  const myNet = (myPaid - myShare) * (kind === 'refund' ? -1 : 1);

  return (
    <Screen title={editing ? 'Edit expense' : kind === 'refund' ? 'Record refund' : 'Split an expense'}
      footer={
        <View style={{ gap: 8 }}>
          {calc.error ? <Text style={[type.caption, { color: c.orange, textAlign: 'center' }]}>{calc.error}</Text>
            : self && parts.includes(self.id) || myPaid ? <Text style={[type.caption, { color: myNet >= 0 ? c.green : c.red, textAlign: 'center', fontWeight: '700' }]}>{myNet === 0 ? 'Your share is fully covered' : myNet > 0 ? `You get back ${formatMoney(myNet, group?.currency, { sign: true })}` : `You owe ${formatMoney(myNet, group?.currency, { sign: true })}`}</Text> : null}
          <Button title={editing ? 'Save changes' : 'Save expense'} onPress={save} disabled={!!calc.error} loading={saving} />
        </View>
      }>
      {!editing && (
        <Step n={1} title="Group">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {groups.map((g) => <Chip key={g.id} label={g.name} selected={groupId === g.id} color={g.color} icon={<GroupIcon name={g.icon} color={groupId === g.id ? '#fff' : g.color} size={14} />} onPress={() => switchGroup(g.id)} />)}
          </ScrollView>
        </Step>
      )}

      <Step n={editing ? 1 : 2} title="Amount & details">
        <Card>
          <AmountInput value={amount} onChange={setAmount} currency={group?.currency ?? 'INR'} autoFocus={!editing} />
          <Field label="What was it for?" placeholder={kind === 'refund' ? 'e.g. Hotel deposit returned' : 'e.g. Dinner at Marina'} value={description} onChangeText={setDescription} maxLength={120} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: space.md }}>
            {categories.map((k) => <Chip key={k.id} label={k.name} selected={category === k.id} onPress={() => setCategory(k.id)} />)}
          </ScrollView>
        </Card>
      </Step>

      <Step n={editing ? 2 : 3} title={kind === 'refund' ? 'Refund received by' : 'Paid by'} right={members.length > 1 ? <Pressable onPress={() => setMultiPay(!multiPay)} hitSlop={8}><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>{multiPay ? 'Single payer' : 'Multiple payers'}</Text></Pressable> : undefined}>
        <Card>
          {!multiPay ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {members.map((m) => {
                const on = payer === m.id;
                return (
                  <Pressable key={m.id} onPress={() => setPayer(m.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={nameOf(m.id)} style={{ alignItems: 'center', width: 64, gap: 4 }}>
                    <Avatar name={m.name} uri={m.image_uri} size={46} ring={on ? c.primary : undefined} />
                    <Text style={[type.caption, { color: on ? c.primary : c.sub, fontWeight: on ? '700' : '500', fontSize: 12 }]} numberOfLines={1}>{nameOf(m.id)}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : members.map((m) => (
            <Row key={m.id} gap={space.md} style={{ paddingVertical: 6 }}>
              <Avatar name={m.name} size={32} />
              <Text style={[type.body, { color: c.text, flex: 1 }]} numberOfLines={1}>{nameOf(m.id)}</Text>
              <TextInput value={payAmts[m.id] ?? ''} onChangeText={(t) => setPayAmts({ ...payAmts, [m.id]: t.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={c.faint}
                accessibilityLabel={`${nameOf(m.id)} paid`} style={[type.amount, { color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, minWidth: 110, textAlign: 'right' }]} />
            </Row>
          ))}
        </Card>
      </Step>

      <Step n={editing ? 3 : 4} title={`Shared between · ${parts.length}`} right={<Pressable hitSlop={8} onPress={() => setParts(parts.length === members.length ? [] : members.map((m) => m.id))}><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>{parts.length === members.length ? 'Clear' : 'Everyone'}</Text></Pressable>}>
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {members.map((m) => {
              const on = parts.includes(m.id);
              return (
                <Pressable key={m.id} onPress={() => toggle(m.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={nameOf(m.id)} style={{ alignItems: 'center', width: 64, gap: 4, opacity: on ? 1 : 0.45 }}>
                  <View>
                    <Avatar name={m.name} uri={m.image_uri} size={46} ring={on ? c.green : undefined} />
                    {on && <View style={{ position: 'absolute', right: -2, bottom: -2, backgroundColor: c.green, borderRadius: 10, padding: 2 }}><Check size={11} color="#fff" strokeWidth={3} /></View>}
                  </View>
                  <Text style={[type.caption, { color: c.text, fontSize: 12 }]} numberOfLines={1}>{nameOf(m.id)}</Text>
                </Pressable>
              );
            })}
          </View>
          <T v="caption" color={c.faint} style={{ marginTop: space.sm }}>Only selected people are charged. Others in the group are not affected.</T>
        </Card>
      </Step>

      <Step n={editing ? 4 : 5} title="How to split">
        <Segmented value={mode} onChange={(m) => { setMode(m); setInputs({}); }} options={[{ value: 'equal', label: 'Equally' }, { value: 'exact', label: 'Amounts' }, { value: 'percent', label: '%' }, { value: 'shares', label: 'Shares' }]} />
        <T v="caption" color={c.sub}>{MODE_HINT[mode]}</T>
      </Step>

      <Step n={editing ? 5 : 6} title="Preview">
        <Card padded={false} style={{ paddingHorizontal: space.lg, paddingVertical: space.xs }}>
          {parts.length === 0 ? <T v="body" color={c.sub} style={{ paddingVertical: space.lg }}>Select at least one person above.</T> : parts.map((id) => {
            const share = calc.allocs?.find((a) => a.personId === id)?.amount;
            return (
              <Row key={id} gap={space.md} style={{ paddingVertical: 10 }}>
                <Avatar name={nameOf(id)} size={34} />
                <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]} numberOfLines={1}>{nameOf(id)}</Text>
                {mode !== 'equal' && (
                  <TextInput value={inputs[id] ?? ''} onChangeText={(t) => setInputs({ ...inputs, [id]: mode === 'shares' ? t.replace(/\D/g, '') : t.replace(/[^0-9.]/g, '') })}
                    keyboardType={mode === 'shares' ? 'number-pad' : 'decimal-pad'} placeholder={mode === 'shares' ? '1' : mode === 'percent' ? '%' : '0'} placeholderTextColor={c.faint}
                    accessibilityLabel={`${nameOf(id)} ${mode}`}
                    style={[type.amount, { color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, width: 84, textAlign: 'right' }]} />
                )}
                <Text style={[type.amount, { color: share != null ? c.text : c.faint, minWidth: 86, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit>{share != null ? formatMoney(share, group?.currency) : '—'}</Text>
              </Row>
            );
          })}
        </Card>
      </Step>

      <Section title="More (optional)">
        <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{METHODS.map((m) => <Chip key={m} label={m} selected={method === m} onPress={() => setMethod(method === m ? null : m)} />)}</View>
        <Field label="Notes" placeholder="Anything to remember" value={notes ?? ''} onChangeText={setNotes} multiline maxLength={2000} />
      </Section>
    </Screen>
  );
}
