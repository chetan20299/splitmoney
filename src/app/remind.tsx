// Payment reminder: a ready-to-send message for one person, sent by the user on WhatsApp (or anywhere) by hand.
import React, { useMemo, useState } from 'react';
import { View, Text, Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MessageCircle, Share2, Copy, Percent, Handshake } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, Avatar, Row, Button, Field, DateField, Section, T, Empty, act, showError, useToast, InfoButton } from '../ui/kit';
import { useData } from '../state/useData';
import * as R from '../db/repo';
import { settlementPlan } from '../core/split';
import { formatMoney, sum } from '../core/money';
import { daysLabel } from '../core/interest';
import { today } from '../core/id';
import { fmtDate, useSettings } from '../state/settings';
import { BRAND } from '../config/brand';

/** WhatsApp link to the person's chat (or the contact picker when no number is saved). */
export function whatsappUrl(phone: string | null, text: string) {
  let d = (phone ?? '').replace(/\D/g, '');
  if (d.length === 10) d = '91' + d; // ponytail: 10-digit numbers assumed Indian; save numbers with a country code to override
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

export function reminderText(r: { name: string; amount: number; interest: number; currency: string; since: string; days: number; due: string | null; group?: string; toMe: boolean }) {
  const s = useSettings.getState(), self = R.getSelf();
  const m = (v: number) => formatMoney(v, r.currency);
  const lines = [
    `Hi ${r.name.split(' ')[0]},`,
    `This is a friendly reminder${self ? ` from ${self.name}` : ''}.`,
    `${r.group ? `For “${r.group}”, ` : ''}${m(r.amount)} is pending since ${fmtDate(r.since)} (${daysLabel(r.days)}).`,
  ];
  if (r.interest) lines.push(`Interest so far: ${m(r.interest)}. Total to pay now: ${m(r.amount + r.interest)}.`);
  if (r.due) lines.push(r.due <= today() ? `It was due on ${fmtDate(r.due)}.` : `Please pay by ${fmtDate(r.due)}.`);
  if (r.toMe && (s.payUpi || s.payPhone)) {
    lines.push('', 'You can pay me here:');
    if (s.payUpi) lines.push(`UPI ID: ${s.payUpi}`);
    if (s.payPhone) lines.push(`GPay / PhonePe / Paytm: ${s.payPhone}`);
  }
  lines.push('', 'Thank you! 🙏', `— sent from ${BRAND.name}`);
  return lines.join('\n');
}

export default function Remind() {
  const c = useTheme();
  const p = useLocalSearchParams<{ loanId?: string; groupId?: string; personId?: string }>();
  const cur = useSettings((s) => s.currency);
  const { data } = useData(() => {
    if (p.loanId) {
      const l = R.getLoan(p.loanId), person = l && R.getPerson(l.person_id);
      if (!l || !person || l.direction !== 'out') return null;
      return { person, amount: l.outstanding, interest: l.interest_due, currency: cur, since: l.date, days: l.days, due: l.due_date, toMe: true, hasInterest: !!l.interest };
    }
    const g = p.groupId ? R.getGroup(p.groupId) : undefined, person = p.personId ? R.getPerson(p.personId) : undefined;
    if (!g || !person) return null;
    const bal = R.groupBalances(g.id), owes = -(bal[person.id] ?? 0), self = R.getSelf()?.id;
    const toMe = sum(settlementPlan(bal).filter((x) => x.from === person.id && x.to === self).map((x) => x.amount));
    const amount = toMe || owes, unpaid = R.groupInterest(g.id)[person.id] ?? 0;
    return { person, amount, interest: owes > 0 ? Math.round(unpaid * Math.min(1, amount / owes)) : 0, currency: g.currency, since: R.groupStart(g.id), days: R.groupDays(g.id),
      due: R.getGroupDue(g.id, person.id), toMe: toMe > 0, group: g.name, hasInterest: !!g.interest };
  }, [p.loanId, p.groupId, p.personId]);
  const auto = useMemo(() => (data ? reminderText({ ...data, name: data.person.name }) : ''), [data]);
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? auto;

  if (data === null) return <Screen title="Reminder"><Empty art="people" title="Nothing to remind" body="This record is settled or no longer exists." /></Screen>;
  if (!data) return <Screen title="Reminder"><View /></Screen>;
  const { person } = data;
  const m = (v: number) => formatMoney(v, data.currency);

  const setDue = (d: string | null) => act(() => (p.loanId ? R.setLoanDue(p.loanId, d) : R.setGroupDue(p.groupId!, person.id, d)), d ? `We’ll ask you on ${fmtDate(d)}` : 'Date cleared');
  const whatsapp = () => Linking.openURL(whatsappUrl(person.phone, text)).catch(showError);
  const copy = () => navigator.clipboard?.writeText(text).then(() => useToast.getState().show('Message copied'), showError);
  const share = () => ((navigator as any).share ? (navigator as any).share({ text }).catch(() => {}) : copy());
  const addInterest = () => (p.loanId
    ? router.push({ pathname: '/loan/edit', params: { id: p.loanId, interestFrom: data.due ?? today() } })
    : router.push({ pathname: '/group/edit', params: { id: p.groupId } }));
  const record = () => (p.loanId ? router.replace(`/loan/${p.loanId}`)
    : router.replace({ pathname: '/settle', params: { groupId: p.groupId, from: person.id, ...(data.toMe ? { to: R.getSelf()?.id, amount: String(data.amount) } : {}) } }));

  return (
    <Screen title="Payment reminder" subtitle={data.group ?? 'Personal'}
      footer={<Button title="Send on WhatsApp" icon={<MessageCircle size={18} color="#fff" />} onPress={whatsapp} />}>
      <Card>
        <Row gap={space.md}>
          <Avatar name={person.name} uri={person.image_uri} size={52} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{data.toMe ? `${person.name} owes you` : `${person.name} owes the group`}</Text>
            <Text style={[type.heading, { color: c.green, fontWeight: '800' }]}>{m(data.amount + data.interest)}</Text>
            <Text style={[type.caption, { color: c.orange, fontWeight: '600' }]}>Pending {daysLabel(data.days)}{data.interest ? ` · includes ${m(data.interest)} interest` : ''}</Text>
          </View>
        </Row>
      </Card>

      <Section title="Expected payment date">
        <DateField label="Money should come in by" value={data.due} onChange={setDue} optional />
        <T v="caption" color={c.sub}>On this date SplitMoney asks you whether the money came in. If not, you can remind again or add interest.</T>
      </Section>

      <Section title="Message" action={edited != null ? 'Reset' : undefined} onAction={() => setEdited(null)}>
        <Field label="Edit before sending" value={text} onChangeText={setEdited} multiline maxLength={2000} style={{ minHeight: 240, maxHeight: 420 }} />
        {!person.phone && <T v="caption" color={c.sub}>No mobile number saved for {person.name}, so WhatsApp will ask you to pick the chat. Add one in People.</T>}
        {data.toMe && !useSettings.getState().payUpi && !useSettings.getState().payPhone && (
          <Text style={[type.caption, { color: c.primary, fontWeight: '700' }]} onPress={() => router.push('/settings')}>Tip: add your UPI ID in Settings → Receive payments so it’s included.</Text>
        )}
        <Row>
          <Button variant="secondary" small title="Share" icon={<Share2 size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={share} style={{ flex: 1 }} />
          <Button variant="secondary" small title="Copy" icon={<Copy size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={copy} style={{ flex: 1 }} />
        </Row>
      </Section>

      <Section title="Other actions">
        <Row>
          <Button variant="secondary" small title="Payment received" icon={<Handshake size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={record} style={{ flex: 1 }} />
          {!data.hasInterest && <Button variant="secondary" small title="Add interest" icon={<Percent size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={addInterest} style={{ flex: 1 }} />}
        </Row>
        <Row style={{ justifyContent: 'center' }}><InfoButton topic="remind" /><T v="caption" color={c.sub}>How reminders work</T></Row>
      </Section>
    </Screen>
  );
}
