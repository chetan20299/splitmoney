import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, TextInput, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Minus, Plus, UserPlus } from '../ui/icons';
import { useTheme, type, space, radius } from '../ui/theme';
import { Screen, Card, Section, Chip, Field, DateField, Segmented, Avatar, Row, Button, act, GroupIcon, Empty, T, goBack, Toggle, Divider, MethodChips, InfoButton } from '../ui/kit';
import * as R from '../db/repo';
import { computeSplit, buildShares, billPart, roundShares, ceilUnit, addFee, SplitMode, Alloc } from '../core/split';
import { CurrencyAmount, useMoneyIn } from '../ui/currency';
import { formatMoney, parseAmount, toInput, sum } from '../core/money';
import { newId, today } from '../core/id';
import { useSettings } from '../state/settings';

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
  const p = useLocalSearchParams<{ id?: string; groupId?: string; kind?: string; pick?: string }>();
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
  const customs = useMemo(() => R.customCategories(), []);

  // Amount as paid, in any currency; `amount` is it in the group's currency. An edited entry's amount excludes its fee.
  const money = useMoneyIn(group?.currency ?? 'INR', editing ? { amount: editing.amount - (editing.fee?.amount ?? 0), fx: editing.fx } : undefined, groupId);
  const amount = money.converted;
  // ATM / bank charges, entered in the same currency as the amount.
  const [feeOn, setFeeOn] = useState(!!editing?.fee);
  const [feeText, setFeeText] = useState(editing?.fee ? toInput(editing.fx?.fee ?? editing.fee.amount) : '');
  const [feeMode, setFeeMode] = useState<'split' | 'payer'>(editing?.fee?.mode ?? 'split');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [category, setCategory] = useState(editing?.category ?? 'food');
  const [date, setDate] = useState(editing?.date ?? today());
  const [method, setMethod] = useState<string | null>(editing ? editing.payment_method : useSettings.getState().lastMethod);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const catOptions = [...categories.map((k) => ({ id: k.id, name: k.name })), ...customs.concat(category && !R.isCategory(category) && !customs.includes(category) ? [category] : []).map((x) => ({ id: x, name: x }))];
  const addCustom = () => { const v = R.cleanCategory(customText); if (v) { setCategory(v); setCustomOpen(false); setCustomText(''); } };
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
  // Bill shared with people outside this group: amount entered = whole bill; only the group's heads are recorded.
  const [outside, setOutside] = useState(false);
  const [people, setPeople] = useState(0);
  const [lendRest, setLendRest] = useState(false);
  const roundDefault = useSettings((s) => s.roundUp);
  const round = group?.round ?? roundDefault; // round figures: the group's setting (Edit group), else the app default
  const fixedGroup = !!p.groupId && !p.pick && !editing; // opened from inside a group: the expense goes there, no switching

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
  const shareVal = (id: string) => (/^\d{1,4}$/.test(inputs[id] ?? '') ? Number(inputs[id]) : 1);
  const ourHeads = mode === 'shares' ? sum(parts.map(shareVal)) : parts.length; // a member's extra guest = one more share
  const heads = Math.max(people, ourHeads + 1); // at least one person from outside
  const bill = outside && amount && ourHeads > 0 ? billPart(amount, heads, ourHeads) : null;
  const exactAmt = outside ? bill?.ours ?? null : amount;
  // Round figures: not when each amount is typed (Amounts) or several people paid.
  const roundable = round && mode !== 'exact' && !multiPay;
  const amt = roundable && exactAmt ? ceilUnit(exactAmt) : exactAmt; // the expense itself, in the group's currency
  const feeIn = feeOn ? parseAmount(feeText) : null; // as entered
  const feeRaw = feeIn ? money.conv(feeIn) ?? 0 : 0;
  const fee = roundable && feeRaw ? ceilUnit(feeRaw) : feeRaw;
  const onlyPayer = feeMode === 'payer' && !multiPay;
  const total = (amt ?? 0) + fee; // what this group records

  const calc = ((): { allocs?: Alloc[]; payers?: Alloc[]; error?: string; left?: number } => {
    const amount = amt;
    if (!amount) return { error: !money.same && money.amount && !money.rate ? 'Enter the exchange rate' : outside ? 'Enter the total bill' : 'Enter an amount' };
    if (feeOn && feeText && !feeIn) return { error: 'Check the ATM / bank charges' };
    if (!parts.length) return { error: 'Select who shares this' };
    let payers: Alloc[];
    if (multiPay) {
      payers = Object.entries(payAmts).map(([personId, v]) => ({ personId, amount: parseAmount(v) ?? -1 })).filter((x) => x.amount !== 0);
      if (payers.some((x) => x.amount < 0)) return { error: 'Check the paid amounts' };
      const left = total - sum(payers.map((x) => x.amount));
      if (left !== 0) return { error: left > 0 ? `${formatMoney(left, currency)} of the payment is unassigned` : `Payments exceed total by ${formatMoney(-left, currency)}` };
    } else {
      if (!payer) return { error: 'Select who paid' };
      payers = [{ personId: payer, amount: total }];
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
      const allocs = computeSplit(amount, mode, vals);
      const base = roundable ? roundShares(amount, allocs, payer) : allocs;
      return { allocs: addFee(base, fee, onlyPayer ? payer : null, roundable ? { payer } : undefined), payers };
    } catch (e: any) { return { error: e.message, payers }; }
  })();

  const save = () => {
    if (!groupId || !calc.allocs || !calc.payers || saving) return;
    setSaving(true);
    const inputFor = (id: string) => (mode === 'equal' ? null : mode === 'shares' ? Number(inputs[id] || 1) : parseAmount(inputs[id] ?? '') ?? 0);
    const shares = buildShares(calc.payers, calc.allocs).map((s) => ({ ...s, input: parts.includes(s.personId) ? inputFor(s.personId) : null }));
    const desc = description.trim() || (kind === 'refund' ? 'Refund' : R.categoryName(category) || 'Expense');
    // Keep the whole-bill maths with the expense so anyone can see how the group's part was worked out.
    const billNote = bill ? `Whole bill ${formatMoney(amount!, currency)} for ${heads} people (${formatMoney(bill.perHead, currency)} each). This group's part: ${ourHeads} of ${heads}. The other ${heads - ourHeads} paid ${formatMoney(bill.others, currency)} outside the group.` : '';
    const r = act(() => R.saveTxn({ id: txnId, groupId, kind, description: desc,
      notes: [billNote, notes.split('\n').filter((l) => !l.startsWith('Whole bill ')).join('\n').trim()].filter(Boolean).join('\n'), amount: total, splitMode: mode, category, paymentMethod: method, date, shares,
      fee: fee ? { amount: fee, mode: onlyPayer ? 'payer' : 'split' } : null, fx: money.fx(feeIn) }, { isNew: !editing }), editing ? 'Expense updated' : kind === 'refund' ? 'Refund recorded' : 'Expense added');
    setSaving(false);
    if (!r) return;
    useSettings.getState().set('lastGroupId', groupId);
    if (method) useSettings.getState().set('lastMethod', method);
    if (bill && lendRest && iPaidAll && kind === 'expense') router.replace({ pathname: '/loan/edit', params: { type: 'lend', amount: String(bill.others), description: `${desc} — share of the bill` } });
    else goBack();
  };

  if (!groups.length && !editing) return <Screen title="Split expense"><Empty art="group" title="Create a group first" body="Expenses live inside groups so balances never mix." cta="Create group" onCta={() => router.replace({ pathname: '/group/edit', params: { hint: 'expense' } })} /></Screen>;

  const myShare = self && calc.allocs ? (calc.allocs.find((a) => a.personId === self.id)?.amount ?? 0) : 0;
  const myPaid = self && calc.payers ? sum(calc.payers.filter((x) => x.personId === self.id).map((x) => x.amount)) : 0;
  const myNet = (myPaid - myShare) * (kind === 'refund' ? -1 : 1);
  const iPaidAll = !!self && !multiPay && payer === self.id;

  return (
    <Screen title={editing ? 'Edit expense' : kind === 'refund' ? 'Record refund' : 'Split an expense'}
      footer={
        <View style={{ gap: 8 }}>
          {calc.error ? <Text style={[type.caption, { color: c.orange, textAlign: 'center' }]}>{calc.error}</Text>
            : self && parts.includes(self.id) || myPaid ? <Text style={[type.caption, { color: myNet >= 0 ? c.green : c.red, textAlign: 'center', fontWeight: '700' }]}>{myNet === 0 ? 'Your share is fully covered' : myNet > 0 ? `You get back ${formatMoney(myNet, group?.currency, { sign: true })}` : `You owe ${formatMoney(myNet, group?.currency, { sign: true })}`}</Text> : null}
          <Button title={editing ? 'Save changes' : 'Save expense'} onPress={save} disabled={!!calc.error} loading={saving} />
        </View>
      }>
      {/* One place for everything you add to a group: an expense, money refunded to the group, or a currency exchange note. */}
      {!editing && groupId && (
        <Segmented value={kind as string} onChange={(v) => {
          const keep = fixedGroup ? {} : { pick: '1' };
          if (v === 'exchange') router.replace({ pathname: '/exchange', params: { groupId, ...(fixedGroup ? { fixed: '1' } : {}) } });
          else if (v !== kind) router.replace({ pathname: '/expense', params: { groupId, kind: v, ...keep } });
        }} options={[{ value: 'expense', label: 'Expense' }, { value: 'refund', label: 'Refund' }, { value: 'exchange', label: 'Exchange' }]} />
      )}
      {!editing && groupId && kind === 'refund' && <T v="caption" color={c.sub}>Money that came back to the group (a returned item, a cancelled booking). It lowers what everyone spent.</T>}
      {fixedGroup && group && (
        <Row gap={space.md} style={{ paddingHorizontal: 2 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: group.color + (c.dark ? '33' : '1F') }}><GroupIcon name={group.icon} color={group.color} size={20} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="caption" color={c.sub}>Adding to</T>
            <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{group.name} · {group.currency}</Text>
          </View>
        </Row>
      )}
      {!editing && !fixedGroup && (
        <Step n={1} title="Group">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {groups.map((g) => <Chip key={g.id} label={g.name} selected={groupId === g.id} color={g.color} icon={<GroupIcon name={g.icon} color={groupId === g.id ? '#fff' : g.color} size={14} />} onPress={() => switchGroup(g.id)} />)}
          </ScrollView>
        </Step>
      )}

      <Step n={editing || fixedGroup ? 1 : 2} title="Amount & details">
        <Card>
          <CurrencyAmount m={money} autoFocus={!editing} label={outside ? 'Total bill (everyone)' : 'Amount'} groupId={groupId ?? undefined} />
          {/* Always offered, off by default: most bills are only the group's. */}
          {(
            <View style={{ gap: space.md, marginBottom: space.md }}>
              <Divider />
              <Toggle label="Bill includes people outside this group" sub={outside ? undefined : 'e.g. 2 of you ate with 1 friend: enter the full bill, record only your part'}
                value={outside} onChange={(v) => { setOutside(v); if (v && people <= ourHeads) setPeople(ourHeads + 1); }} />
              {outside && (
                <>
                  <Row>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T v="bodyStrong">People on the bill</T>
                      <T v="caption" color={c.sub}>Everyone who shared it, including you</T>
                    </View>
                    <Stepper value={heads} min={ourHeads + 1} onChange={setPeople} />
                  </Row>
                  <BillBreakdown bill={bill} heads={heads} ourHeads={ourHeads} currency={currency} />
                  {bill && iPaidAll && kind === 'expense' && (
                    <Toggle label={`I paid the whole bill (${formatMoney(amount!, currency)})`} sub={`Next, record the ${formatMoney(bill.others, currency)} the others owe you in Personal`} value={lendRest} onChange={setLendRest} />
                  )}
                </>
              )}
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="bodyStrong">Round figures · {round ? 'on' : 'off'} for this group</T>
              <T v="caption" color={c.sub}>{!round ? 'Exact amounts with paise. Change it in Edit group.' : mode === 'exact' ? 'Not used when you type each amount' : multiPay ? 'Not used with multiple payers'
                : exactAmt && amt !== exactAmt ? `${formatMoney(exactAmt, currency)} → ${formatMoney(amt!, currency)} · shares in whole numbers` : 'Shares in whole numbers; the payer covers the paise. Change it in Edit group.'}</T>
            </View>
            <InfoButton topic="round" />
          </View>
          <View style={{ gap: space.sm, marginBottom: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={{ flex: 1 }}><Toggle label="ATM / bank charges" value={feeOn} onChange={setFeeOn} sub={feeOn ? undefined : 'Extra fee for withdrawing cash or paying abroad'} /></View>
              <InfoButton topic="fee" />
            </View>
            {feeOn && (
              <>
                <Field label={`Charges (${money.currency})`} placeholder="e.g. 250" keyboardType="decimal-pad" value={feeText} maxLength={12}
                  onChangeText={(t) => setFeeText(t.replace(/[^0-9.]/g, ''))} error={feeText && !feeIn ? 'Enter a valid amount (max 2 decimals)' : null} />
                {!multiPay && <Segmented value={feeMode} onChange={setFeeMode} options={[{ value: 'split', label: 'Split like the expense' }, { value: 'payer', label: `Only ${payer ? nameOf(payer) : 'the payer'}` }]} />}
                <T v="caption" color={c.sub}>{fee ? `${formatMoney(fee, currency)} added: ${onlyPayer ? `${payer ? nameOf(payer) : 'the payer'} pays all of it` : 'everyone pays it in proportion to their share'} · total ${formatMoney(total, currency)}` : multiPay ? 'Split like the expense (several people paid).' : 'Choose who pays the charges.'}</T>
              </>
            )}
          </View>
          <Field label="What was it for?" placeholder={kind === 'refund' ? 'e.g. Hotel deposit returned' : 'e.g. Dinner at Marina'} value={description} onChangeText={setDescription} maxLength={120} />
          <Text style={[type.caption, { color: c.sub, fontWeight: '600', marginTop: space.md, marginBottom: space.sm }]}>Category</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {catOptions.map((k) => <Chip key={k.id} label={k.name} selected={category === k.id} onPress={() => setCategory(k.id)} />)}
            <Chip label="+ Custom" selected={customOpen} onPress={() => setCustomOpen(!customOpen)} />
          </View>
          {customOpen && (
            <Row style={{ marginTop: space.sm, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}><Field label="Custom category" placeholder="e.g. Pets, Gifts, Education" value={customText} onChangeText={setCustomText} onSubmitEditing={addCustom} maxLength={30} autoFocus /></View>
              <Button small title="Add" onPress={addCustom} disabled={!customText.trim()} />
            </Row>
          )}
          <View style={{ marginTop: space.md }}><MethodChips value={method} onChange={setMethod} label={kind === 'refund' ? 'Received as' : 'Paid with'} /></View>
        </Card>
      </Step>

      <Step n={editing || fixedGroup ? 2 : 3} title={kind === 'refund' ? 'Refund received by' : 'Paid by'} right={members.length > 1 ? <Pressable onPress={() => setMultiPay(!multiPay)} hitSlop={8}><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>{multiPay ? 'Single payer' : 'Multiple payers'}</Text></Pressable> : undefined}>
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
                accessibilityLabel={`${nameOf(m.id)} paid`} style={[type.amount, { color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, width: 104, textAlign: 'right' }]} />
            </Row>
          ))}
        </Card>
      </Step>

      <Step n={editing || fixedGroup ? 3 : 4} title={`Shared between · ${parts.length}`} right={<Pressable hitSlop={8} onPress={() => setParts(parts.length === members.length ? [] : members.map((m) => m.id))}><Text style={[type.caption, { color: c.primary, fontWeight: '700' }]}>{parts.length === members.length ? 'Clear' : 'Everyone'}</Text></Pressable>}>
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

      <Step n={editing || fixedGroup ? 4 : 5} title="How to split">
        <Segmented value={mode} onChange={(m) => { setMode(m); setInputs({}); }} options={[{ value: 'equal', label: 'Equally' }, { value: 'exact', label: 'Amounts' }, { value: 'percent', label: '%' }, { value: 'shares', label: 'Shares' }]} />
        <T v="caption" color={c.sub}>{MODE_HINT[mode]}</T>
      </Step>

      <Step n={editing || fixedGroup ? 5 : 6} title="Preview">
        <Card padded={false} style={{ paddingHorizontal: space.lg, paddingVertical: space.xs }}>
          {parts.length === 0 ? <T v="body" color={c.sub} style={{ paddingVertical: space.lg }}>Select at least one person above.</T> : parts.map((id) => {
            const share = calc.allocs?.find((a) => a.personId === id)?.amount;
            return (
              <Row key={id} gap={space.md} style={{ paddingVertical: 10 }}>
                <Avatar name={nameOf(id)} size={34} />
                {/* Name with the resulting share under it, so the input never squeezes the name on small phones. */}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{nameOf(id)}</Text>
                  {mode !== 'equal' && <Text style={[type.caption, { color: share != null ? c.sub : c.faint, fontWeight: '700' }]} numberOfLines={1}>{share != null ? formatMoney(share, group?.currency) : '—'}</Text>}
                </View>
                {mode !== 'equal' && (
                  <TextInput value={inputs[id] ?? ''} onChangeText={(t) => setInputs({ ...inputs, [id]: mode === 'shares' ? t.replace(/\D/g, '') : t.replace(/[^0-9.]/g, '') })}
                    keyboardType={mode === 'shares' ? 'number-pad' : 'decimal-pad'} placeholder={mode === 'shares' ? '1' : mode === 'percent' ? '%' : '0'} placeholderTextColor={c.faint}
                    accessibilityLabel={`${nameOf(id)} ${mode}`}
                    style={[type.amount, { color: c.text, borderWidth: 1, borderColor: c.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, width: 88, textAlign: 'right' }]} />
                )}
                {mode === 'equal' && <Text style={[type.amount, { color: share != null ? c.text : c.faint, textAlign: 'right' }]} numberOfLines={1}>{share != null ? formatMoney(share, group?.currency) : '—'}</Text>}
              </Row>
            );
          })}
        </Card>
      </Step>

      <Section title="More (optional)">
        <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
        <Field label="Notes" placeholder="Anything to remember" value={notes ?? ''} onChangeText={setNotes} multiline maxLength={2000} />
      </Section>
    </Screen>
  );
}

function Stepper({ value, min, onChange }: { value: number; min: number; onChange: (v: number) => void }) {
  const c = useTheme();
  const btn = (label: string, icon: React.ReactNode, next: number, off: boolean) => (
    <Pressable onPress={() => !off && onChange(next)} disabled={off} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft, opacity: off ? 0.4 : pressed ? 0.7 : 1 })}>
      {icon}
    </Pressable>
  );
  return (
    <Row gap={space.sm}>
      {btn('One person fewer', <Minus size={18} color={c.primary} />, value - 1, value <= min)}
      <Text style={[type.heading, { color: c.text, minWidth: 30, textAlign: 'center', fontVariant: ['tabular-nums'] }]} accessibilityLabel={`${value} people on the bill`}>{value}</Text>
      {btn('One person more', <Plus size={18} color={c.primary} />, value + 1, value >= 99)}
    </Row>
  );
}

function BillBreakdown({ bill, heads, ourHeads, currency }: { bill: ReturnType<typeof billPart> | null; heads: number; ourHeads: number; currency?: string }) {
  const c = useTheme();
  const m = (v: number) => formatMoney(v, currency);
  const others = heads - ourHeads;
  return (
    <View style={{ borderRadius: radius.md, backgroundColor: c.primarySoft, padding: space.md, gap: 8 }} accessibilityLiveRegion="polite">
      <Row gap={space.sm}>
        <UserPlus size={16} color={c.primary} />
        <Text style={[type.caption, { color: c.text, flex: 1 }]}>{bill ? `${m(bill.perHead)} per person · ${heads} people` : `${heads} people on the bill`}</Text>
      </Row>
      <Row>
        <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]}>This group’s part · {ourHeads} {ourHeads === 1 ? 'person' : 'people'}</Text>
        <Text style={[type.amount, { color: c.primary }]}>{bill ? m(bill.ours) : '—'}</Text>
      </Row>
      <Row>
        <Text style={[type.caption, { color: c.sub, flex: 1 }]}>Outside the group · {others} {others === 1 ? 'person pays' : 'people pay'} their own</Text>
        <Text style={[type.caption, { color: c.sub, fontWeight: '700' }]}>{bill ? m(bill.others) : '—'}</Text>
      </Row>
      <T v="caption" color={c.sub}>Only the group’s part is recorded below. Choose who paid it and how to split it — then settle up inside the group as usual.</T>
    </View>
  );
}
