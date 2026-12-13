// Currency exchange note for a group trip (₹50,000 → $600 at the airport). For reference only: it never changes
// balances or totals. Expenses paid with that cash are added normally, in whatever currency they were paid.
import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowUpDown, Trash2 } from '../ui/icons';
import { useTheme, type, space, radius } from '../ui/theme';
import { Screen, Card, AmountInput, Field, DateField, Chip, Button, Row, T, act, confirm, goBack, IconButton, InfoButton, Segmented, Section } from '../ui/kit';
import { CurrencyButton, fmtRate } from '../ui/currency';
import * as R from '../db/repo';
import { currencySymbol } from '../core/money';
import { today, newId } from '../core/id';
import { rateInfo } from '../services/rates';

export default function ExchangeNote() {
  const c = useTheme();
  const p = useLocalSearchParams<{ groupId?: string; id?: string; fixed?: string }>();
  const ex = p.id ? R.getExchange(p.id) : undefined;
  const groupId = ex?.group_id ?? p.groupId ?? '';
  const g = R.getGroup(groupId);
  const members = R.groupMembers(groupId);
  const self = R.getSelf()?.id;
  const [id] = useState(p.id ?? newId());
  const [fromCur, setFromCur] = useState(ex?.from_cur ?? g?.currency ?? 'INR');
  const [toCur, setToCur] = useState(ex?.to_cur ?? R.getSetting('lastExchangeCur') ?? (g?.currency === 'USD' ? 'EUR' : 'USD'));
  const [fromAmt, setFromAmt] = useState<number | null>(ex?.from_amt ?? null);
  const [toAmt, setToAmt] = useState<number | null>(ex?.to_amt ?? null);
  const [person, setPerson] = useState<string | null>(ex?.person_id ?? null);
  const [location, setLocation] = useState(ex?.location ?? '');
  const [note, setNote] = useState(ex?.note ?? '');
  const [date, setDate] = useState(ex?.date ?? today());
  if (!g) return <Screen title="Currency exchange"><T>Group not found.</T></Screen>;

  // What you got for one unit given, and the other way round.
  const rate = fromAmt && toAmt ? toAmt / fromAmt : null;
  const market = fromCur !== toCur ? rateInfo(fromCur, toCur) : null;
  const diff = rate && market ? (rate / market.rate - 1) * 100 : null;
  const save = () => {
    if (!fromAmt || !toAmt) return;
    const ok = act(() => R.saveExchange({ id, groupId, date, fromCur, fromAmt, toCur, toAmt, personId: person, location, note }), ex ? 'Exchange note updated' : 'Exchange note saved');
    if (ok) { R.setSetting('lastExchangeCur', toCur); goBack(); }
  };

  return (
    <Screen title={ex ? 'Edit exchange note' : 'Currency exchange'} subtitle={`${g.name} · for reference, not in totals`}
      right={ex ? <IconButton icon={<Trash2 size={18} color={c.red} />} label="Delete" onPress={() => confirm('Delete this note?', 'It is only a note, so no balance changes.', 'Delete', () => { if (act(() => (R.deleteExchange(id), true), 'Note deleted')) goBack(); })} /> : undefined}
      footer={<Button title={ex ? 'Save changes' : 'Save note'} onPress={save} disabled={!fromAmt || !toAmt || fromCur === toCur} />}>
      {!ex && (
        <Segmented value="exchange" onChange={(v) => { if (v !== 'exchange') router.replace({ pathname: '/expense', params: { groupId, kind: v, ...(p.fixed ? {} : { pick: '1' }) } }); }}
          options={[{ value: 'expense', label: 'Expense' }, { value: 'refund', label: 'Refund' }, { value: 'exchange', label: 'Exchange' }]} />
      )}
      <Card>
        <AmountInput value={fromAmt} onChange={setFromAmt} currency={fromCur} label="You gave" autoFocus={!ex} />
        <CurrencyButton value={fromCur} onChange={setFromCur} label="Gave currency" />
      </Card>
      {/* Swap: turn "gave ₹ got $" into "gave $ got ₹" in one tap. */}
      <View style={{ alignItems: 'center', marginVertical: -space.md - 6, zIndex: 1 }}>
        <IconButton icon={<ArrowUpDown size={20} color="#fff" />} tint={c.primary} label="Swap the two currencies"
          onPress={() => { setFromCur(toCur); setToCur(fromCur); setFromAmt(toAmt); setToAmt(fromAmt); }} />
      </View>
      <Card>
        <AmountInput value={toAmt} onChange={setToAmt} currency={toCur} label="You got" />
        <CurrencyButton value={toCur} onChange={setToCur} label="Got currency" base={fromCur} />
        {fromCur === toCur && <T v="caption" color={c.red} center style={{ marginTop: 8 }}>Choose two different currencies</T>}
        {rate && fromCur !== toCur && (
          <View style={{ borderRadius: radius.md, backgroundColor: c.primarySoft, padding: space.md, gap: 4, marginTop: space.md }}>
            <Row>
              <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]}>1 {toCur} = {currencySymbol(fromCur).trim()}{fmtRate(1 / rate)}</Text>
              <InfoButton topic="exchange" />
            </Row>
            <T v="caption" color={c.sub}>1 {fromCur} = {currencySymbol(toCur).trim()}{fmtRate(rate)}</T>
            {diff != null && Math.abs(diff) >= 0.05 && <T v="caption" color={diff < 0 ? c.orange : c.green}>{`Market rate ${fmtRate(1 / market!.rate)}: you got ${Math.abs(diff).toFixed(1)}% ${diff < 0 ? 'less' : 'more'} than the market.`}</T>}
          </View>
        )}
      </Card>
      <T v="caption" color={c.sub}>Just a note to remember the rate you got. It is not counted in group totals. Add what you spend with this cash as normal expenses.</T>
      <Section title="Details">
        <Card>
          <View style={{ gap: space.md }}>
            <Field label="Where (optional)" placeholder="e.g. Bangkok airport" value={location} onChangeText={setLocation} maxLength={80} />
            <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
            <View style={{ gap: 6 }}>
              <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>Who exchanged (optional)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {members.map((m) => <Chip key={m.id} label={m.id === self ? 'You' : m.name} selected={person === m.id} onPress={() => setPerson(person === m.id ? null : m.id)} />)}
              </View>
            </View>
            <Field label="Note (optional)" placeholder="e.g. 2% commission included" value={note} onChangeText={setNote} maxLength={200} />
          </View>
        </Card>
      </Section>
    </Screen>
  );
}
