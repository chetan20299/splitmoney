import React, { useMemo, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, UserPlus, Pipette } from '../../ui/icons';
import { useTheme, type, space, GROUP_COLORS, radius } from '../../ui/theme';
import { Screen, Field, Button, Chip, Section, GroupIcon, GROUP_ICONS, Avatar, act, Row, Card, T, goBack, InterestFields, Toggle, InfoButton } from '../../ui/kit';
import { getGroup, groupMembers, listPeople, saveGroup, savePerson, getSelf } from '../../db/repo';
import { useSettings } from '../../state/settings';
import { CurrencyButton } from '../../ui/currency';
import { today } from '../../core/id';
import { currencySymbol } from '../../core/money';
import type { Interest } from '../../core/interest';

const CATS = [
  { id: 'friends', label: 'Friends', icon: 'users', color: '#2563EB' }, { id: 'family', label: 'Family', icon: 'home', color: '#059669' },
  { id: 'travel', label: 'Travel', icon: 'plane', color: '#0891B2' }, { id: 'business', label: 'Business', icon: 'briefcase', color: '#172554' },
  { id: 'office', label: 'Office', icon: 'office', color: '#7C3AED' }, { id: 'shopping', label: 'Shopping', icon: 'shopping', color: '#DB2777' },
  { id: 'personal', label: 'Personal', icon: 'user', color: '#D97706' }, { id: 'custom', label: 'Custom', icon: 'sparkles', color: '#DC2626' },
];

export default function GroupEdit() {
  const c = useTheme();
  const { id, hint } = useLocalSearchParams<{ id?: string; hint?: string }>();
  const existing = id ? getGroup(id) : undefined;
  const defCur = useSettings((s) => s.currency);
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [category, setCategory] = useState(existing?.category ?? 'friends');
  const [icon, setIcon] = useState(existing?.icon ?? 'users');
  const [color, setColor] = useState(existing?.color ?? '#2563EB');
  const [currency, setCurrency] = useState(existing?.currency ?? defCur);
  const [people, setPeople] = useState(listPeople());
  const [members, setMembers] = useState<string[]>(() => (id ? groupMembers(id).map((m) => m.id) : [getSelf()?.id].filter(Boolean) as string[]));
  const [interest, setInterest] = useState<Interest | null>(existing?.interest ?? null);
  const [round, setRound] = useState(existing?.round ?? useSettings.getState().roundUp); // per group; new groups start from Settings
  const [newName, setNewName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const pickCat = (cid: string) => {
    const k = CATS.find((x) => x.id === cid)!;
    setCategory(cid);
    if (!existing) { setIcon(k.icon); setColor(k.color); }
  };
  const toggle = (pid: string) => setMembers((m) => (m.includes(pid) ? m.filter((x) => x !== pid) : [...m, pid]));
  const addPerson = () => {
    const pid = act(() => savePerson({ name: newName }));
    if (pid) { setPeople(listPeople()); setMembers((m) => [...m, pid]); setNewName(''); }
  };
  const save = () => {
    if (!name.trim()) return setErr('Give your group a name');
    const gid = act(() => saveGroup({ id, name, description, category, icon, color, currency, memberIds: members, interest, round }), existing ? 'Group updated' : 'Group created');
    if (!gid) return;
    useSettings.getState().set('lastGroupId', gid);
    if (hint === 'expense') router.replace({ pathname: '/expense', params: { groupId: gid } });
    else if (existing) goBack();
    else router.replace(`/group/${gid}`);
  };
  const custom = !GROUP_COLORS.includes(color);
  const preview = useMemo(() => ({ bg: color + (c.dark ? '33' : '1F') }), [color, c.dark]);

  return (
    <Screen title={existing ? 'Edit group' : 'New group'} subtitle={hint === 'expense' ? 'Create a group first, then add the expense' : undefined}
      footer={<Button title={existing ? 'Save changes' : 'Create group'} onPress={save} disabled={!name.trim() || members.length === 0} />}>
      <Card>
        <Row gap={space.md}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: preview.bg, alignItems: 'center', justifyContent: 'center' }}><GroupIcon name={icon} color={color} size={28} /></View>
          <View style={{ flex: 1 }}><Field label="Group name" placeholder="e.g. Goa Trip 2026" value={name} onChangeText={(t) => { setName(t); setErr(null); }} error={err} maxLength={60} autoFocus={!existing} /></View>
        </Row>
      </Card>

      <Section title="Type">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{CATS.map((k) => <Chip key={k.id} label={k.label} selected={category === k.id} onPress={() => pickCat(k.id)} />)}</View>
      </Section>

      <Section title={`Members · ${members.length}`}>
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {people.map((p) => {
              const on = members.includes(p.id);
              return (
                <Pressable key={p.id} onPress={() => toggle(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name}
                  style={{ alignItems: 'center', width: 66, gap: 4 }}>
                  <View>
                    <Avatar name={p.name} uri={p.image_uri} size={48} ring={on ? c.primary : undefined} />
                    {on && <View style={{ position: 'absolute', right: -2, bottom: -2, backgroundColor: c.primary, borderRadius: 10, padding: 2 }}><Check size={12} color="#fff" strokeWidth={3} /></View>}
                  </View>
                  <Text style={[type.caption, { color: on ? c.text : c.sub, fontSize: 12 }]} numberOfLines={1}>{p.is_self ? 'You' : p.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Row style={{ marginTop: space.lg }}>
            <View style={{ flex: 1 }}><Field label="Add someone new" placeholder="Name" value={newName} onChangeText={setNewName} onSubmitEditing={addPerson} returnKeyType="done" maxLength={80} /></View>
            <Button small icon={<UserPlus size={16} color={c.dark ? '#BFDBFE' : c.primary} />} variant="secondary" title="Add" onPress={addPerson} disabled={!newName.trim()} style={{ marginTop: 22 }} />
          </Row>
          <T v="caption" color={c.faint} style={{ marginTop: 6 }}>People don’t need SplitMoney installed.</T>
        </Card>
      </Section>

      <Section title="Icon & colour">
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {Object.keys(GROUP_ICONS).map((k) => (
              <Pressable key={k} onPress={() => setIcon(k)} accessibilityLabel={`Icon ${k}`} accessibilityState={{ selected: icon === k }}
                style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: icon === k ? color + '26' : c.cardAlt, borderWidth: icon === k ? 1.5 : 0, borderColor: color }}>
                <GroupIcon name={k} color={icon === k ? color : c.sub} size={20} />
              </Pressable>
            ))}
          </View>
          <Row gap={10} style={{ marginTop: space.lg, flexWrap: 'wrap' }}>
            {GROUP_COLORS.map((col) => (
              <Pressable key={col} onPress={() => setColor(col)} accessibilityLabel={`Colour ${col}`} accessibilityState={{ selected: color === col }}
                style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: col, alignItems: 'center', justifyContent: 'center' }}>
                {color === col && <Check size={16} color="#fff" strokeWidth={3} />}
              </Pressable>
            ))}
            {/* Any colour: the phone's own colour picker */}
            <label aria-label="Pick any colour" style={{ position: 'relative', width: 34, height: 34, borderRadius: 17, overflow: 'hidden', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: custom ? color : 'conic-gradient(#EF4444, #F59E0B, #22C55E, #06B6D4, #3B82F6, #A855F7, #EF4444)' }}>
              {custom ? <Check size={16} color="#fff" strokeWidth={3} /> : <Pipette size={15} color="#fff" strokeWidth={2.5} />}
              <input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', border: 0, padding: 0 }} />
            </label>
          </Row>
          {custom && <T v="caption" color={c.sub} style={{ marginTop: space.sm }}>Custom colour {color}</T>}
        </Card>
      </Section>

      <Section title="Details">
        <Field label="Description (optional)" placeholder="What's this group for?" value={description ?? ''} onChangeText={setDescription} multiline maxLength={500} />
        <Text style={[type.caption, { color: c.sub, fontWeight: '600' }]}>Group currency</Text>
        <CurrencyButton value={currency} onChange={setCurrency} label="Group currency" />
        <T v="caption" color={c.faint}>Balances and totals are kept in this currency. Expenses paid in any other currency are converted at that day’s rate.{existing ? ' Changing it does not convert entries already added.' : ''}</T>
      </Section>
      <Section title="Splitting">
        <Card>
          <Row gap={space.sm}>
            <View style={{ flex: 1 }}>
              <Toggle label="Round figures" value={round} onChange={setRound}
                sub={round ? `On for every expense in this group: ${currencySymbol(currency).trim()}50.10 → ${currencySymbol(currency).trim()}51, shares in whole numbers` : 'Off: exact amounts with paise'} />
            </View>
            <InfoButton topic="round" />
          </Row>
        </Card>
      </Section>
      <Section title="Interest">
        <Card><InterestFields value={interest} onChange={setInterest} defaultFrom={today()} sub="Off. Turn on to charge interest on what members owe." /></Card>
      </Section>
      <View style={{ height: radius.sm }} />
    </Screen>
  );
}
