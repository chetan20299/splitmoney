// A thing lent or borrowed: a book, a drill, a watch kept as security for money. One screen to add, edit and track it:
// who has it, since when, when it should come back, and "Mark returned". Nothing here touches any money total.
import React, { useState } from 'react';
import { View, Text, Pressable, Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { UserPlus, Trash2, Bell, CircleCheck, RotateCcw, Package } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Card, Field, DateField, Button, Avatar, Row, Segmented, act, confirm, Section, T, goBack, IconButton, Badge, showError } from '../../ui/kit';
import * as R from '../../db/repo';
import { newId, today } from '../../core/id';
import { formatMoney, parseAmount, toInput } from '../../core/money';
import { daysLabel, daysBetween } from '../../core/interest';
import { useSettings, fmtDate } from '../../state/settings';
import { whatsappUrl } from '../remind';

export default function ThingEdit() {
  const c = useTheme();
  const p = useLocalSearchParams<{ id?: string; direction?: 'out' | 'in'; personId?: string }>();
  const ex = p.id ? R.getThing(p.id) : undefined;
  const cur = useSettings((s) => s.currency);
  const [id] = useState(p.id ?? newId());
  const [direction, setDirection] = useState<'out' | 'in'>(ex?.direction ?? p.direction ?? 'out');
  const [people, setPeople] = useState(R.listPeople().filter((x) => !x.is_self));
  const [personId, setPersonId] = useState<string | undefined>(ex?.person_id ?? p.personId);
  const [newName, setNewName] = useState('');
  const [name, setName] = useState(ex?.name ?? '');
  const [qty, setQty] = useState(ex?.qty ? String(ex.qty) : '');
  const [date, setDate] = useState(ex?.date ?? today());
  const [due, setDue] = useState<string | null>(ex?.due_date ?? null);
  const [value, setValue] = useState(ex?.value ? toInput(ex.value) : '');
  const [note, setNote] = useState(ex?.note ?? '');
  const loan = ex?.loan_id ? R.getLoan(ex.loan_id) : undefined;
  const out = direction === 'out';
  const person = people.find((x) => x.id === personId);
  const qtyN = qty ? Number(qty) : null, valueN = value ? parseAmount(value) : null;
  const bad = !personId || !name.trim() || (!!qty && !(qtyN! >= 1 && qtyN! <= 9999)) || (!!value && valueN == null);

  const addPerson = () => { const pid = act(() => R.savePerson({ name: newName })); if (pid) { setPeople(R.listPeople().filter((x) => !x.is_self)); setPersonId(pid); setNewName(''); } };
  const fields = () => ({ id, personId: personId!, direction, name, qty: qtyN, date, dueDate: due, value: valueN, note, loanId: ex?.loan_id ?? null, returnedOn: ex?.returned_on ?? null });
  const save = () => {
    if (bad) return;
    if (act(() => R.saveThing(fields()), ex ? 'Saved' : out ? 'Lent thing recorded' : 'Borrowed thing recorded')) goBack();
  };
  const setReturned = (on: string | null) => {
    if (bad) return;
    if (act(() => R.saveThing({ ...fields(), returnedOn: on }), on ? (out ? 'Marked as returned to you 🎉' : 'Marked as given back 🎉') : 'Marked as not returned')) goBack();
  };
  const remind = () => {
    const me = R.getSelf()?.name;
    const text = [`Hi ${person?.name ?? ''},`, `A gentle reminder about my ${name.trim()}${qtyN && qtyN > 1 ? ` (×${qtyN})` : ''} that I lent you on ${fmtDate(date)}.`,
      due ? `Could you please return it by ${fmtDate(due)}?` : 'Could you please return it when you can?', `Thanks!${me ? ` — ${me}` : ''}`].join('\n');
    Linking.openURL(whatsappUrl(person?.phone ?? null, text)).catch(showError);
  };

  return (
    <Screen title={ex ? name || 'Thing' : out ? 'Lend a thing' : 'Borrow a thing'} subtitle={ex ? (out ? `Lent to ${person?.name ?? ''}` : `Borrowed from ${person?.name ?? ''}`) : 'Not money: things to get back or give back'}
      right={ex ? <IconButton icon={<Trash2 size={18} color={c.red} />} label="Delete" onPress={() => confirm('Delete this thing?', 'Only this record is removed.', 'Delete', () => { if (act(() => (R.deleteThing(id), true), 'Deleted')) goBack(); })} /> : undefined}
      footer={
        <View style={{ gap: 8 }}>
          {ex && !ex.returned_on && (
            <Row>
              {out && <Button variant="secondary" title="Remind" icon={<Bell size={18} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={remind} style={{ flex: 1 }} />}
              <Button title={out ? 'Got it back' : 'Gave it back'} icon={<CircleCheck size={18} color="#fff" />} onPress={() => setReturned(today())} disabled={bad} style={{ flex: 1.4 }} />
            </Row>
          )}
          <Button variant={ex && !ex.returned_on ? 'secondary' : 'primary'} title={ex ? 'Save changes' : 'Save'} onPress={save} disabled={bad} />
        </View>
      }>
      {ex && (
        <Card>
          <Row gap={space.md}>
            <View style={{ width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.dark ? '#422006' : '#FEF3C7' }}><Package size={24} color={c.dark ? '#FCD34D' : '#B45309'} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="caption" color={c.sub}>{ex.returned_on ? `Returned ${fmtDate(ex.returned_on)}` : `With ${out ? person?.name : 'you'} for ${daysLabel(daysBetween(ex.date, today()))}`}</T>
              <Text style={[type.heading, { color: c.text }]} numberOfLines={2}>{ex.name}{ex.qty ? ` ×${ex.qty}` : ''}</Text>
            </View>
            {ex.returned_on ? <Badge status="settled" label="Returned" /> : ex.due_date && ex.due_date < today() ? <Badge status="overdue" /> : <Badge status="pending" label={out ? 'Lent' : 'With you'} />}
          </Row>
          {ex.returned_on && (
            <Pressable onPress={() => setReturned(null)} hitSlop={8} style={{ marginTop: space.md, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <RotateCcw size={14} color={c.primary} /><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>Not returned after all? Undo</Text>
            </Pressable>
          )}
        </Card>
      )}
      {loan && (
        <Pressable onPress={() => router.push(`/loan/${loan.id}`)} style={({ pressed }) => ({ padding: space.md, borderRadius: radius.md, backgroundColor: c.primarySoft, opacity: pressed ? 0.7 : 1 })}>
          <T v="bodyStrong">Kept as security for money</T>
          <T v="caption" color={c.sub}>{loan.direction === 'out' ? `You gave ${formatMoney(loan.amount, cur)} to ${person?.name}` : `You borrowed ${formatMoney(loan.amount, cur)} from ${person?.name}`} · {fmtDate(loan.date)} · open record ›</T>
        </Pressable>
      )}

      {!ex && <Segmented value={direction} onChange={setDirection} options={[{ value: 'out', label: 'I lent it' }, { value: 'in', label: 'I borrowed it' }]} />}

      <Section title={out ? 'Lent to' : 'Borrowed from'}>
        <Card>
          {people.length === 0 && <T v="caption" color={c.sub}>Add the person below.</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {people.map((x) => (
              <Pressable key={x.id} onPress={() => setPersonId(x.id)} accessibilityRole="radio" accessibilityState={{ checked: personId === x.id }} accessibilityLabel={x.name} style={{ alignItems: 'center', width: 64, gap: 4 }}>
                <Avatar name={x.name} uri={x.image_uri} size={46} ring={personId === x.id ? c.primary : undefined} />
                <Text style={[type.caption, { color: personId === x.id ? c.primary : c.sub, fontSize: 12, fontWeight: personId === x.id ? '700' : '500' }]} numberOfLines={1}>{x.name}</Text>
              </Pressable>
            ))}
          </View>
          <Row style={{ marginTop: space.md }}>
            <View style={{ flex: 1 }}><Field label="New person" placeholder="Name" value={newName} onChangeText={setNewName} onSubmitEditing={addPerson} maxLength={80} /></View>
            <Button small variant="secondary" title="Add" icon={<UserPlus size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={addPerson} disabled={!newName.trim()} style={{ marginTop: 22 }} />
          </Row>
        </Card>
      </Section>

      <Section title="The thing">
        <Card>
          <View style={{ gap: space.md }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 3 }}><Field label="What is it?" placeholder="e.g. Book, Drill, Laptop charger" value={name} onChangeText={setName} maxLength={60} autoFocus={!ex} /></View>
              <View style={{ flex: 1 }}><Field label="How many" placeholder="1" keyboardType="number-pad" inputMode="numeric" value={qty} onChangeText={(t) => setQty(t.replace(/\D/g, '').slice(0, 4))} /></View>
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}><DateField label={out ? 'Lent on' : 'Borrowed on'} value={date} onChange={(d) => d && setDate(d)} /></View>
              <View style={{ flex: 1 }}><DateField label="Return by" value={due} onChange={setDue} optional /></View>
            </Row>
            <Field label={`Approx. value in ${cur} (optional)`} placeholder="For your memory only, not added anywhere" keyboardType="decimal-pad" inputMode="decimal" value={value} onChangeText={(t) => setValue(t.replace(/[^0-9.]/g, ''))} maxLength={12} />
            <Field label="Note (optional)" placeholder="e.g. Blue cover, has my name inside" value={note ?? ''} onChangeText={setNote} multiline maxLength={500} />
          </View>
        </Card>
      </Section>
    </Screen>
  );
}
