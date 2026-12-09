import React, { useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { router } from 'expo-router';
import { ArrowUpRight, ArrowDownLeft, FileText } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Hero, Stat, Button, Segmented, Card, Avatar, Row, Empty, Progress, Badge, IconButton, Section, PickerSheet, showError, ErrorState } from '../../ui/kit';
import { useData } from '../../state/useData';
import { useSettings, fmtDate } from '../../state/settings';
import { listLoans, personalTotals, LoanSummary } from '../../db/repo';
import { formatMoney } from '../../core/money';
import { daysLabel } from '../../core/interest';
import { loansReportBlocks } from '../../services/pdf';
import { openPdf as exportPdf } from '../../ui/pdfSheet';

export default function PersonalScreen() {
  const c = useTheme();
  const cur = useSettings((s) => s.currency);
  const [tab, setTab] = useState<'out' | 'in' | 'settled'>('out');
  const [pdf, setPdf] = useState(false);
  const [shown, setShown] = useState(20);
  const { data, error, reload } = useData(() => ({ t: personalTotals(), loans: listLoans() }));
  const m = (v: number) => formatMoney(v, cur);

  // Person-wise accounts for the selected tab.
  const accounts = useMemo(() => {
    const ls = (data?.loans ?? []).filter((l) => (tab === 'settled' ? l.outstanding === 0 : l.direction === tab && l.outstanding > 0));
    const by = new Map<string, { person: string; name: string; loans: LoanSummary[] }>();
    for (const l of ls) (by.get(l.person_id) ?? by.set(l.person_id, { person: l.person_id, name: l.person_name, loans: [] }).get(l.person_id)!).loans.push(l);
    return [...by.values()];
  }, [data, tab]);

  return (
    <Screen title="Personal" back={false} large
      right={<IconButton icon={<FileText size={20} color={c.text} />} onPress={() => setPdf(true)} label="Export PDF" />}>
      {error ? <ErrorState message={error} onRetry={reload} /> : !data ? null : (
        <>
          <Hero from="#064E3B" to="#0D9488">
            <Text style={[type.micro, { color: 'rgba(255,255,255,0.8)' }]}>Personal balance</Text>
            <Text style={[type.display, { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(data.t.receivable - data.t.payable, cur, { sign: true })}</Text>
            <Row gap={space.lg}>
              <Stat label="To receive" v={data.t.receivable} currency={cur} color="#A7F3D0" onDark signed />
              <Stat label="To pay" v={-data.t.payable} currency={cur} color="#FECACA" onDark signed />
            </Row>
            {data.t.overdue > 0 && <Text style={[type.caption, { color: '#FDE68A', fontWeight: '700' }]}>⚠ {m(data.t.overdue)} overdue across {data.t.overdueCount} record(s)</Text>}
          </Hero>

          <Row>
            <Button title="Give money" icon={<ArrowUpRight size={18} color="#fff" />} onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'lend' } })} style={{ flex: 1 }} />
            <Button title="Borrow money" variant="secondary" icon={<ArrowDownLeft size={18} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'borrow' } })} style={{ flex: 1 }} />
          </Row>

          <Card>
            <Row gap={space.lg}><Stat label="Total lent" v={data.t.lent} currency={cur} /><Stat label="Received back" v={data.t.received} currency={cur} color={c.blue} /></Row>
            <View style={{ marginVertical: space.md }}><Progress value={data.t.lent ? data.t.received / data.t.lent : 0} /></View>
            <Row gap={space.lg}><Stat label="Total borrowed" v={data.t.borrowed} currency={cur} /><Stat label="Paid back" v={data.t.paid} currency={cur} color={c.blue} /></Row>
            <View style={{ marginTop: space.md }}><Progress value={data.t.borrowed ? data.t.paid / data.t.borrowed : 0} color={c.orange} /></View>
          </Card>

          <Segmented value={tab} onChange={(t) => { setTab(t); setShown(20); }} options={[{ value: 'out', label: 'You gave' }, { value: 'in', label: 'You took' }, { value: 'settled', label: `Settled · ${data.t.settledCount}` }]} />

          {accounts.length === 0 ? (
            <Empty art="wallet" title={tab === 'settled' ? 'Nothing settled yet' : tab === 'out' ? 'No money given' : 'No money borrowed'}
              body="Track loans, advances, credit and debit with anyone — separate from your groups." cta={tab === 'settled' ? undefined : tab === 'out' ? 'Give money' : 'Borrow money'}
              onCta={() => router.push({ pathname: '/loan/edit', params: { type: tab === 'out' ? 'lend' : 'borrow' } })} />
          ) : accounts.slice(0, shown).map((a, i) => {
            const total = a.loans.reduce((x, l) => x + l.amount, 0), repaid = a.loans.reduce((x, l) => x + l.repaid, 0), out = total - repaid;
            const days = Math.max(...a.loans.map((l) => l.days)), interest = a.loans.reduce((x, l) => x + l.interest_due, 0);
            return (
              <Section key={a.person} title={a.name}>
                <Card delay={i * 40} onPress={a.loans.length === 1 ? () => router.push(`/loan/${a.loans[0].id}`) : undefined}>
                  <Row gap={space.md}>
                    <Avatar name={a.name} />
                    <View style={{ flex: 1 }}>
                      <Text style={[type.caption, { color: c.sub }]}>{tab === 'settled' ? 'Fully settled' : tab === 'out' ? 'Owes you' : 'You owe'}</Text>
                      <Text style={[type.heading, { color: tab === 'settled' ? c.blue : tab === 'out' ? c.green : c.red, fontWeight: '800' }]}>{tab === 'settled' ? m(total) : formatMoney(tab === 'out' ? out : -out, cur, { sign: true })}</Text>
                    </View>
                    <Text style={[type.caption, { color: c.sub }]}>{a.loans.length} record{a.loans.length > 1 ? 's' : ''}</Text>
                  </Row>
                  <View style={{ marginTop: space.md, gap: 6 }}>
                    <Progress value={total ? repaid / total : 0} color={tab === 'in' ? c.orange : c.green} />
                    <Text style={[type.caption, { color: c.sub }]}>{m(repaid)} of {m(total)} repaid · {tab === 'settled' ? `settled in ${daysLabel(days)}` : `pending ${daysLabel(days)}`}{interest ? ` · + ${m(interest)} interest` : ''}</Text>
                  </View>
                  {a.loans.length > 1 && a.loans.map((l) => (
                    <Row key={l.id} gap={space.sm} style={{ paddingTop: space.md }}>
                      <Text style={[type.body, { color: c.text, flex: 1 }]} numberOfLines={1} onPress={() => router.push(`/loan/${l.id}`)}>{l.description || l.label || l.type} · {fmtDate(l.date)}</Text>
                      {l.overdue ? <Badge status="overdue" /> : null}
                      <Text style={[type.amount, { color: l.outstanding ? (l.direction === 'out' ? c.green : c.red) : c.blue }]} onPress={() => router.push(`/loan/${l.id}`)}>{l.outstanding ? formatMoney(l.direction === 'out' ? l.outstanding : -l.outstanding, cur, { sign: true }) : m(l.amount)}</Text>
                    </Row>
                  ))}
                  {a.loans.length === 1 && a.loans[0].overdue ? <View style={{ marginTop: 8 }}><Badge status="overdue" label={`Overdue since ${fmtDate(a.loans[0].due_date!)}`} /></View> : null}
                </Card>
              </Section>
            );
          })}
        </>
      )}
      {accounts.length > shown && <Button variant="secondary" title={`Show more (${accounts.length - shown})`} onPress={() => setShown(shown + 20)} />}
      <PickerSheet visible={pdf} onClose={() => setPdf(false)} title="Export PDF"
        options={[{ value: 'out', label: 'Lending report', sub: 'Everything you gave and what came back' }, { value: 'in', label: 'Borrowing report', sub: 'Everything you took and what you paid' }]}
        onPick={(v) => exportPdf(loansReportBlocks(v as 'out' | 'in', cur), { scope: 'personal', groupId: null }).catch(showError)} />
    </Screen>
  );
}
