import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ArrowDown } from '../ui/icons';
import { useTheme, type } from '../ui/theme';
import { Screen, Card, DateField, Chip, Field, Button, Avatar, Row, act, T, PickerSheet, goBack, MethodChips, Toggle, InfoButton } from '../ui/kit';
import * as R from '../db/repo';
import { formatMoney } from '../core/money';
import { newId, today } from '../core/id';
import { CurrencyAmount, useMoneyIn } from '../ui/currency';


function Person({ name, label, onPress }: { name: string; label: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${name}`} style={{ alignItems: 'center', gap: 6, flex: 1 }}>
      <Text style={[type.micro, { color: c.sub }]}>{label}</Text>
      <Avatar name={name} size={60} />
      <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{name}</Text>
      <Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>Change</Text>
    </Pressable>
  );
}

export default function Settle() {
  const c = useTheme();
  const p = useLocalSearchParams<{ groupId: string; from?: string; to?: string; amount?: string; id?: string }>();
  const editing = p.id ? R.getTxn(p.id) : undefined;
  const editShares = p.id ? R.getShares(p.id) : [];
  const groupId = editing?.group_id ?? p.groupId;
  const group = R.getGroup(groupId);
  const members = useMemo(() => R.groupMembers(groupId), [groupId]);
  const bal = useMemo(() => R.groupBalances(groupId), [groupId]);
  const self = R.getSelf();
  const debtors = members.filter((m) => (bal[m.id] ?? 0) < 0);
  const [from, setFrom] = useState(editShares.find((s) => s.paid > 0)?.personId ?? p.from ?? (self && bal[self.id] < 0 ? self.id : debtors[0]?.id ?? members[0]?.id));
  const [to, setTo] = useState(editShares.find((s) => s.owed > 0)?.personId ?? p.to ?? members.find((m) => m.id !== from && (bal[m.id] ?? 0) > 0)?.id ?? members.find((m) => m.id !== from)?.id);
  const money = useMoneyIn(group?.currency ?? 'INR', editing ? { amount: editing.amount, fx: editing.fx } : p.amount ? { amount: Number(p.amount) } : undefined, groupId);
  const amount = money.converted;
  const setAmount = (v: number) => { money.setCurrency(money.target); money.setAmount(v); }; // quick chips are in the group's currency
  const [date, setDate] = useState(editing?.date ?? today());
  const [method, setMethod] = useState<string | null>(editing?.payment_method ?? null);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [pick, setPick] = useState<'from' | 'to' | null>(null);
  const [id] = useState(p.id ?? newId());
  const unpaid = useMemo(() => (editing ? {} : R.groupInterest(groupId)), [groupId, editing]);
  const [withInterest, setWithInterest] = useState(true);
  const name = (pid?: string) => (pid === self?.id ? 'You' : members.find((m) => m.id === pid)?.name ?? 'Select');
  const cur = group?.currency;

  const owes = from && to ? Math.max(0, Math.min(-(bal[from] ?? 0), bal[to] ?? 0)) : 0;
  const valid = !!amount && amount > 0 && from && to && from !== to;
  // Interest on this payment: the payer's unpaid interest, in proportion to how much of their debt it clears.
  const owedByFrom = from ? -(bal[from] ?? 0) : 0;
  const interest = from && unpaid[from] && amount && owedByFrom > 0 ? Math.round(unpaid[from] * Math.min(1, amount / owedByFrom)) : 0;
  const save = () => {
    if (!valid) return;
    const ok = editing
      ? act(() => R.saveTxn({ id, groupId, kind: 'settlement', description: `${members.find((m) => m.id === from)?.name} paid ${members.find((m) => m.id === to)?.name}`, notes, amount: amount!, splitMode: 'exact', paymentMethod: method, date,
          shares: [{ personId: from!, paid: amount!, owed: 0 }, { personId: to!, paid: 0, owed: amount! }], fx: money.fx() }, { isNew: false }), 'Settlement updated')
      : act(() => R.settleWithInterest({ id, groupId, from: from!, to: to!, amount: amount!, interest: withInterest ? interest : 0, date, paymentMethod: method, notes, fx: money.fx() }), 'Settlement recorded 🤝');
    if (ok) goBack();
  };
  if (!group) return <Screen title="Settle up"><T>Group not found.</T></Screen>;


  return (
    <Screen title={editing ? 'Edit settlement' : 'Settle up'} subtitle={group.name} footer={<Button title={editing ? 'Save changes' : 'Record payment'} onPress={save} disabled={!valid} />}>
      <Card>
        <Row style={{ alignItems: 'flex-start' }}>
          <Person name={name(from)} label="Paid by" onPress={() => setPick('from')} />
          <View style={{ paddingTop: 44 }}><ArrowDown size={22} color={c.blue} style={{ transform: [{ rotate: '-90deg' }] }} /></View>
          <Person name={name(to)} label="Paid to" onPress={() => setPick('to')} />
        </Row>
        {from === to && <Text style={[type.caption, { color: c.red, textAlign: 'center', marginTop: 8 }]}>Choose two different people</Text>}
      </Card>
      <Card>
        <CurrencyAmount m={money} groupId={groupId} />
        {owes > 0 && (
          <Row style={{ justifyContent: 'center' }}>
            <Chip label={`Full amount ${formatMoney(owes, cur)}`} selected={amount === owes} onPress={() => setAmount(owes)} />
            {owes >= 2 && <Chip label="Half" selected={amount === Math.floor(owes / 2)} onPress={() => setAmount(Math.floor(owes / 2))} />}
          </Row>
        )}
        {amount != null && owes > 0 && amount > owes && <T v="caption" color={c.orange} center style={{ marginTop: 8 }}>This is more than {name(from)} owes {name(to)} — the difference will show as a balance.</T>}
      </Card>
      {interest > 0 && (
        <Card>
          <Row>
            <View style={{ flex: 1 }}>
              <Toggle label={`Include interest ${formatMoney(interest, cur)}`} value={withInterest} onChange={setWithInterest}
                sub={withInterest ? `${name(from)} pays ${formatMoney(amount! + interest, cur)} in total` : 'Interest stays pending'} />
            </View>
            <InfoButton topic="interest" />
          </Row>
        </Card>
      )}
      <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
      <MethodChips value={method} onChange={setMethod} label={'Paid with'} />
      <Field label="Notes (optional)" value={notes ?? ''} onChangeText={setNotes} multiline maxLength={2000} />
      <PickerSheet visible={!!pick} onClose={() => setPick(null)} title={pick === 'from' ? 'Who paid?' : 'Who received?'}
        options={members.map((m) => ({ value: m.id, label: name(m.id), sub: (bal[m.id] ?? 0) === 0 ? 'Settled' : (bal[m.id] > 0 ? 'Gets back ' : 'Owes ') + formatMoney(bal[m.id], cur, { sign: true }), icon: <Avatar name={m.name} size={36} /> }))}
        onPick={(v) => (pick === 'from' ? setFrom(v) : setTo(v))} />
    </Screen>
  );
}
