import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { UserPlus } from '../../ui/icons';
import { useTheme, type as ty, space } from '../../ui/theme';
import { Screen, Card, Field, DateField, Chip, Button, Avatar, Row, Segmented, act, Section, T, goBack, MethodChips, InterestFields } from '../../ui/kit';
import * as R from '../../db/repo';
import { newId, today } from '../../core/id';
import { useSettings } from '../../state/settings';
import type { Interest } from '../../core/interest';
import { CurrencyAmount, useMoneyIn } from '../../ui/currency';

const TYPES: { v: R.LoanType; l: string; d: 'out' | 'in'; hint: string }[] = [
  { v: 'lend', l: 'Lend', d: 'out', hint: 'You gave money that will be paid back' },
  { v: 'borrow', l: 'Borrow', d: 'in', hint: 'You took money you will pay back' },
  { v: 'advance', l: 'Advance', d: 'out', hint: 'Money paid in advance to someone' },
  { v: 'debit', l: 'Debit', d: 'out', hint: 'Money that left your account to them' },
  { v: 'credit', l: 'Credit', d: 'in', hint: 'Money credited to you by them' },
  { v: 'custom', l: 'Custom', d: 'out', hint: 'Name your own type' },
];

export default function LoanEdit() {
  const c = useTheme();
  const p = useLocalSearchParams<{ id?: string; type?: R.LoanType; personId?: string; amount?: string; description?: string; interestFrom?: string }>();
  const ex = p.id ? R.getLoan(p.id) : undefined;
  const cur = useSettings((s) => s.currency);
  const [id] = useState(p.id ?? newId());
  const [type, setType] = useState<R.LoanType>(ex?.type ?? p.type ?? 'lend');
  const [direction, setDirection] = useState<'out' | 'in'>(ex?.direction ?? TYPES.find((t) => t.v === (p.type ?? 'lend'))!.d);
  const [label, setLabel] = useState(ex?.label ?? '');
  const [people, setPeople] = useState(R.listPeople().filter((x) => !x.is_self));
  const [personId, setPersonId] = useState<string | undefined>(ex?.person_id ?? p.personId);
  const [newName, setNewName] = useState('');
  // Personal records are kept in your default currency; money given or taken abroad is converted at that day's rate.
  const money = useMoneyIn(cur, ex ? { amount: ex.amount, fx: ex.fx } : p.amount && /^\d+$/.test(p.amount) ? { amount: Number(p.amount) } : undefined, 'personal');
  const amount = money.converted;
  const [date, setDate] = useState(ex?.date ?? today());
  const [due, setDue] = useState<string | null>(ex?.due_date ?? null);
  const [description, setDescription] = useState(ex?.description ?? p.description ?? '');
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [method, setMethod] = useState<string | null>(ex?.payment_method ?? null);
  // From a reminder ("not received yet"): interest switched on, starting from the expected date.
  const [interest, setInterest] = useState<Interest | null>(ex?.interest ?? (p.interestFrom ? { rate: 0, period: 'month', from: p.interestFrom } : null));

  // A thing kept as security for this money (a deposit or pledge). Gave money: their thing is with you; borrowed: yours is with them.
  const linked = ex ? R.thingsOfLoan(ex.id)[0] : undefined;
  const [security, setSecurity] = useState(linked?.name ?? '');
  const pickType = (t: R.LoanType) => { setType(t); if (t !== 'custom') setDirection(TYPES.find((x) => x.v === t)!.d); };
  const addPerson = () => { const pid = act(() => R.savePerson({ name: newName })); if (pid) { setPeople(R.listPeople().filter((x) => !x.is_self)); setPersonId(pid); setNewName(''); } };
  const save = () => {
    if (!personId || !amount) return;
    const ok = act(() => R.saveLoan({ id, personId, type, direction, label: type === 'custom' ? label : null, amount, date, dueDate: due, description, notes, paymentMethod: method, interest, fx: money.fx() }, { isNew: !ex }),
      ex ? 'Record updated' : direction === 'out' ? 'Money given recorded' : 'Money received recorded');
    if (!ok) return;
    const thing = security.trim();
    // Keep the security thing in step with the money record (same person, dates); clearing the field removes it.
    if (thing) act(() => R.saveThing({ id: linked?.id, personId, direction: direction === 'out' ? 'in' : 'out', name: thing, qty: linked?.qty, date, dueDate: due && due >= date ? due : null,
      returnedOn: linked?.returned_on && linked.returned_on >= date ? linked.returned_on : null, value: linked?.value, note: linked?.note, loanId: id }));
    else if (linked) act(() => R.deleteThing(linked.id));
    if (ex) goBack(); else router.replace(`/loan/${id}`);
  };

  return (
    <Screen title={ex ? 'Edit record' : direction === 'out' ? 'Give money' : 'Borrow money'}
      footer={<Button title={ex ? 'Save changes' : 'Save'} onPress={save} disabled={!personId || !amount || (type === 'custom' && !label.trim())} />}>
      <Section title="Type">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{TYPES.map((t) => <Chip key={t.v} label={t.l} selected={type === t.v} color={t.d === 'out' ? c.green : c.red} onPress={() => pickType(t.v)} />)}</View>
        <T v="caption" color={c.sub}>{TYPES.find((t) => t.v === type)!.hint}</T>
        {type === 'custom' && (
          <>
            <Field label="Type name" placeholder="e.g. Deposit" value={label ?? ''} onChangeText={setLabel} maxLength={40} />
            <Segmented value={direction} onChange={setDirection} options={[{ value: 'out', label: 'I gave money' }, { value: 'in', label: 'I received money' }]} />
          </>
        )}
      </Section>

      <Section title={direction === 'out' ? 'Given to' : 'Received from'}>
        <Card>
          {people.length === 0 && <T v="caption" color={c.sub}>Add the person below.</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {people.map((x) => (
              <Pressable key={x.id} onPress={() => setPersonId(x.id)} accessibilityRole="radio" accessibilityState={{ checked: personId === x.id }} accessibilityLabel={x.name} style={{ alignItems: 'center', width: 64, gap: 4 }}>
                <Avatar name={x.name} uri={x.image_uri} size={46} ring={personId === x.id ? c.primary : undefined} />
                <Text style={[ty.caption, { color: personId === x.id ? c.primary : c.sub, fontSize: 12, fontWeight: personId === x.id ? '700' : '500' }]} numberOfLines={1}>{x.name}</Text>
              </Pressable>
            ))}
          </View>
          <Row style={{ marginTop: space.md }}>
            <View style={{ flex: 1 }}><Field label="New person" placeholder="Name" value={newName} onChangeText={setNewName} onSubmitEditing={addPerson} maxLength={80} /></View>
            <Button small variant="secondary" title="Add" icon={<UserPlus size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={addPerson} disabled={!newName.trim()} style={{ marginTop: 22 }} />
          </Row>
        </Card>
      </Section>

      <Card><CurrencyAmount m={money} /></Card>
      <Field label="Description (optional)" placeholder="e.g. For bike repair" value={description ?? ''} onChangeText={setDescription} maxLength={120} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><DateField label="Date" value={date} onChange={(d) => d && setDate(d)} /></View>
        <View style={{ flex: 1 }}><DateField label="Due date" value={due} onChange={setDue} optional /></View>
      </Row>
      <MethodChips value={method} onChange={setMethod} label={direction === 'out' ? 'Given via' : 'Received via'} />
      <Field label="Notes" value={notes ?? ''} onChangeText={setNotes} multiline maxLength={2000} />
      <Card>
        <Field label="Kept as security (optional)" placeholder={direction === 'out' ? 'e.g. Their watch, documents, bike key' : 'e.g. My gold chain, laptop'}
          value={security} onChangeText={setSecurity} maxLength={60} />
        <T v="caption" color={c.sub} style={{ marginTop: 6 }}>{direction === 'out' ? 'A thing of theirs you keep until this money is repaid.' : 'A thing of yours they keep until you repay.'} It shows in Personal → Things, and you are reminded to hand it back when the money is settled.</T>
      </Card>
      <Card><InterestFields value={interest} onChange={setInterest} defaultFrom={due ?? date} /></Card>
    </Screen>
  );
}
