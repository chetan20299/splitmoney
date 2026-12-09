import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Pencil, Trash2, Handshake, Bell, Percent } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Card, Avatar, Row, Badge, Button, Progress, Sheet, DateField, Field, Segmented, Chip, act, confirm, Empty, Divider, IconButton, T, goBack, MethodChips, InfoButton } from '../../ui/kit';
import { ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import * as R from '../../db/repo';
import { formatMoney } from '../../core/money';
import { fmtDate, useSettings } from '../../state/settings';
import { newId, today } from '../../core/id';
import { daysLabel, PERIOD_PER } from '../../core/interest';
import { CurrencyAmount, useMoneyIn } from '../../ui/currency';

const TYPE_LABEL: Record<string, string> = { lend: 'Lent', borrow: 'Borrowed', credit: 'Credit', debit: 'Debit', advance: 'Advance', custom: 'Custom' };

export default function LoanDetail() {
  const c = useTheme();
  const cur = useSettings((s) => s.currency);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useData(() => { const l = R.getLoan(id); return l ? { l, pays: R.loanPayments(id) } : null; }, [id]);
  const [open, setOpen] = useState(false);
  const money = useMoneyIn(cur, undefined, 'personal');
  const amt = money.converted;
  const setAmt = (v: number | null) => { money.setCurrency(cur); money.setAmount(v); }; // quick chips are in your currency
  const [date, setDate] = useState(today());
  const [kind, setKind] = useState<R.LoanPayment['kind']>('repayment');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<string | null>(null);
  const [payId, setPayId] = useState(newId());
  if (data === null) return <Screen title="Record"><Empty title="Not found" body="This record was deleted." art="wallet" /></Screen>;
  if (!data) return <Screen title="Record"><View /></Screen>;
  const { l, pays } = data;
  const m = (v: number) => formatMoney(v, cur);
  const out = l.direction === 'out';
  const due = l.outstanding + l.interest_due; // everything still to pay, interest included
  const max = kind === 'repayment' ? due : l.outstanding;

  const addPay = () => {
    if (!amt) return;
    const ok = act(() => R.addLoanPayment({ id: payId, loanId: id, kind, amount: amt, date, note, paymentMethod: method, fx: money.fx() }), amt === max ? 'Fully settled 🎉' : 'Repayment recorded');
    if (ok) { setOpen(false); setAmt(null); setNote(''); setMethod(null); setPayId(newId()); }
  };

  return (
    <Screen title={TYPE_LABEL[l.type] === 'Custom' ? l.label ?? 'Record' : TYPE_LABEL[l.type]} subtitle={l.person_name}
      right={<Row><IconButton icon={<Pencil size={18} color={c.text} />} onPress={() => router.push({ pathname: '/loan/edit', params: { id } })} label="Edit" />
        <IconButton icon={<Trash2 size={18} color={c.red} />} onPress={() => confirm('Delete this record?', `This removes the record and its ${pays.length} repayment(s). Group balances are not affected.`, 'Delete', () => { if (act(() => (R.deleteLoan(id), true), 'Record deleted')) goBack(); })} label="Delete" /></Row>}
      footer={due > 0 ? (
        <Row>
          {out && <Button variant="secondary" title="Remind" icon={<Bell size={18} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/remind', params: { loanId: id } })} style={{ flex: 1 }} />}
          <Button title={out ? 'Record repayment' : 'Record repayment made'} icon={<Plus size={18} color="#fff" />} onPress={() => { setKind('repayment'); setAmt(due); setOpen(true); }} style={{ flex: 1.6 }} />
        </Row>
      ) : undefined}>
      <Card>
        <Row gap={space.md}>
          <Avatar name={l.person_name} size={52} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Row>
              <Text style={[type.caption, { color: c.sub, flex: 1 }]} numberOfLines={1}>{l.outstanding === 0 ? 'Settled' : out ? `${l.person_name} owes you` : `You owe ${l.person_name}`}</Text>
              {l.outstanding === 0 ? <Badge status="settled" /> : l.overdue ? <Badge status="overdue" /> : <Badge status="pending" />}
            </Row>
            <Text style={[type.display, { color: l.outstanding === 0 ? c.blue : out ? c.green : c.red, fontSize: 30 }]} numberOfLines={1}>{l.outstanding === 0 ? m(l.amount) : formatMoney(out ? l.outstanding : -l.outstanding, cur, { sign: true })}</Text>
          </View>
        </Row>
        <View style={{ marginTop: space.lg, gap: 6 }}>
          <Progress value={l.repaid / l.amount} color={out ? c.green : c.orange} />
          <Row><T v="caption" color={c.sub} style={{ flex: 1 }}>{m(l.repaid)} repaid</T><T v="caption" color={c.sub}>of {m(l.amount)}</T></Row>
          <T v="caption" color={l.outstanding ? c.orange : c.blue} style={{ fontWeight: '700' }}>{l.outstanding ? `Pending ${daysLabel(l.days)} · since ${fmtDate(l.date)}` : `Settled in ${daysLabel(l.days)}`}</T>
        </View>
        {!!l.interest && (
          <Row gap={space.sm} style={{ marginTop: space.md, padding: space.md, borderRadius: 14, backgroundColor: c.primarySoft }}>
            <Percent size={16} color={c.primary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="caption" color={c.sub}>Interest {(l.interest.rate / 100).toFixed(2).replace(/\.?0+$/, '')}% {PERIOD_PER[l.interest.period]} from {fmtDate(l.interest.from)}</T>
              <T v="bodyStrong" color={out ? c.green : c.red}>{l.interest_due ? `${m(l.interest_due)} interest due · total ${m(due)}` : 'No interest due'}</T>
            </View>
            <InfoButton topic="interest" />
          </Row>
        )}
      </Card>
      <Card>
        {[['Date', fmtDate(l.date)], ['Due', l.due_date ? fmtDate(l.due_date) : '—'], ['Method', l.payment_method ?? '—'], ...(l.fx ? [['Paid in', R.fxLabel(l.fx)!]] : []), ['Description', l.description ?? '—']].map(([k, v]) => (
          <Row key={k} style={{ paddingVertical: 4 }}><T v="caption" color={c.sub} style={{ width: 100 }}>{k}</T><T v="caption" style={{ flex: 1 }}>{v}</T></Row>
        ))}
        {!!l.notes && <T v="body" color={c.sub} style={{ marginTop: 8 }}>{l.notes}</T>}
      </Card>
      <Text style={[type.micro, { color: c.sub }]}>Repayments</Text>
      {pays.length === 0 ? <Empty art="wallet" title="No repayments yet" body="Partial repayments are fine — record each one as it happens." /> : (
        <ListCard>
          {pays.map((p, i) => (
            <View key={p.id}>
              {i > 0 && <Divider />}
              <Row gap={space.md} style={{ paddingVertical: 12 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.blueSoft, alignItems: 'center', justifyContent: 'center' }}><Handshake size={18} color={c.blue} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.bodyStrong, { color: c.text }]}>{p.kind === 'repayment' ? 'Repayment' : p.kind === 'refund' ? 'Refund' : p.kind === 'interest' ? 'Interest' : 'Adjustment'}</Text>
                  <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{fmtDate(p.date)}{p.payment_method ? ` · ${p.payment_method}` : ''}{p.fx ? ` · ${R.fxLabel(p.fx)}` : ''}{p.note ? ` · ${p.note}` : ''}</Text>
                </View>
                <Text style={[type.amount, { color: c.blue }]}>{m(p.amount)}</Text>
                <IconButton icon={<Trash2 size={16} color={c.sub} />} label="Delete repayment" onPress={() => confirm('Delete repayment?', `${m(p.amount)} will be added back to the outstanding amount.`, 'Delete', () => act(() => R.deleteLoanPayment(p.id), 'Repayment deleted'))} />
              </Row>
            </View>
          ))}
        </ListCard>
      )}

      <Sheet visible={open} onClose={() => setOpen(false)} title={out ? `Repayment from ${l.person_name}` : `Repayment to ${l.person_name}`}>
        <CurrencyAmount m={money} />
        <Row style={{ justifyContent: 'center' }}>
          <Chip label={`Full ${m(max)}`} selected={amt === max} onPress={() => setAmt(max)} />
          {max >= 2 && <Chip label="Half" selected={amt === Math.floor(max / 2)} onPress={() => setAmt(Math.floor(max / 2))} />}
        </Row>
        {kind === 'repayment' && l.interest_due > 0 && <T v="caption" color={c.sub} center>Includes {m(l.interest_due)} interest, which is paid first.</T>}
        {amt != null && amt > max && <T v="caption" color={c.red} center>That’s more than the {m(max)} {max === l.outstanding ? 'outstanding' : 'due with interest'}.</T>}
        <Segmented value={kind} onChange={setKind} options={[{ value: 'repayment', label: 'Repayment' }, { value: 'refund', label: 'Refund' }, { value: 'adjustment', label: 'Adjustment' }]} />
        <DateField label="Date" value={date} onChange={(d) => d && setDate(d)} />
        <MethodChips value={method} onChange={setMethod} label={out ? 'Received via' : 'Paid via'} />
        <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} />
        <Button title="Save repayment" onPress={addPay} disabled={!amt || amt > max} />
      </Sheet>
    </Screen>
  );
}
