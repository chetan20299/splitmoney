// Add or edit one of your own spends (My Spends). Never touches groups or the personal ledger.
import React, { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Trash2 } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, Field, DateField, Chip, Button, Row, act, confirm, goBack, IconButton, MethodChips } from '../ui/kit';
import { CurrencyAmount, useMoneyIn } from '../ui/currency';
import * as R from '../db/repo';
import { newId, today } from '../core/id';
import { useSettings } from '../state/settings';

export default function SpendEdit() {
  const c = useTheme();
  const p = useLocalSearchParams<{ id?: string }>();
  const ex = p.id ? R.getSpend(p.id) : undefined;
  const home = useSettings((s) => s.currency);
  const [id] = useState(p.id ?? newId());
  const money = useMoneyIn(ex?.currency ?? home, ex ? { amount: ex.amount, fx: ex.fx } : undefined, 'spends');
  const [note, setNote] = useState(ex?.note ?? '');
  const [category, setCategory] = useState(ex?.category ?? 'food');
  const [method, setMethod] = useState<string | null>(ex ? ex.method : useSettings.getState().lastMethod);
  const [date, setDate] = useState(ex?.date ?? today());
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const customs = useMemo(() => R.customCategories(), []);
  const cats = [...R.CATEGORIES.map((k) => ({ id: k.id, name: k.name })), ...customs.concat(category && !R.isCategory(category) && !customs.includes(category) ? [category] : []).map((x) => ({ id: x, name: x }))];
  const addCustom = () => { const v = R.cleanCategory(customText); if (v) { setCategory(v); setCustomOpen(false); setCustomText(''); } };

  const save = (again = false) => {
    if (!money.converted) return;
    const ok = act(() => R.saveSpend({ id: again ? undefined : id, date, amount: money.converted!, currency: money.target, category, method, note, fx: money.fx() }), ex ? 'Spend updated' : 'Spend added');
    if (!ok) return;
    if (method) useSettings.getState().set('lastMethod', method);
    if (again) { money.setAmount(null); setNote(''); } else goBack();
  };

  return (
    <Screen title={ex ? 'Edit spend' : 'Add spend'} subtitle="My Spends · only you, not shared"
      right={ex ? <IconButton icon={<Trash2 size={18} color={c.red} />} label="Delete" onPress={() => confirm('Delete this spend?', 'It is removed from My Spends. Groups and Personal are not affected.', 'Delete', () => { if (act(() => (R.deleteSpend(id), true), 'Spend deleted')) goBack(); })} /> : undefined}
      footer={
        <Row>
          {!ex && <Button variant="secondary" title="Save & add more" onPress={() => save(true)} disabled={!money.converted} style={{ flex: 1 }} />}
          <Button title={ex ? 'Save changes' : 'Save'} onPress={() => save()} disabled={!money.converted} style={{ flex: 1 }} />
        </Row>
      }>
      <Card>
        <CurrencyAmount m={money} autoFocus={!ex} />
        <View style={{ marginTop: space.md }}><Field label="What for? (optional)" placeholder="e.g. Lunch at office, Petrol" value={note} onChangeText={setNote} maxLength={200} /></View>
      </Card>
      <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>Category</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cats.map((k) => <Chip key={k.id} label={k.name} selected={category === k.id} onPress={() => setCategory(k.id)} />)}
        <Chip label="+ Custom" selected={customOpen} onPress={() => setCustomOpen(!customOpen)} />
      </View>
      {customOpen && (
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Custom category" placeholder="e.g. Pets, Gifts, Education" value={customText} onChangeText={setCustomText} onSubmitEditing={addCustom} maxLength={30} autoFocus /></View>
          <Button small title="Add" onPress={addCustom} disabled={!customText.trim()} />
        </Row>
      )}
      <MethodChips value={method} onChange={setMethod} />
      <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
    </Screen>
  );
}
