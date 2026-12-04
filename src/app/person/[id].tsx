import React, { useState } from 'react';
import { View, Text, Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Pencil, Trash2, Phone, FileText, ArrowUpRight, ArrowDownLeft } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Card, Avatar, Row, Section, Empty, IconButton, Button, act, confirm, Divider, GroupIcon, showError, Stat, Signed, goBack } from '../../ui/kit';
import { TxnRow, ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import * as R from '../../db/repo';
import { fmtDate, useSettings } from '../../state/settings';
import { personReportBlocks } from '../../services/pdf';
import { openPdf as exportPdf } from '../../ui/pdfSheet';

export default function PersonDetail() {
  const c = useTheme();
  const cur = useSettings((s) => s.currency);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [limit, setLimit] = useState(30);
  const { data } = useData(() => {
    const p = R.getPerson(id);
    return p ? { p, groups: R.personGroupBalances(id), totals: R.personalTotals(id), hist: R.listHistory({ personId: id }, limit, 0) } : null;
  }, [id, limit]);
  if (data === null) return <Screen title="Person"><Empty art="people" title="Not found" body="This person was removed." /></Screen>;
  if (!data) return <Screen title="Person"><View /></Screen>;
  const { p, groups, totals, hist } = data;

  return (
    <Screen title={p.is_self ? `${p.name} (You)` : p.name}
      right={<Row>
        <IconButton icon={<Pencil size={18} color={c.text} />} onPress={() => router.push({ pathname: '/person/edit', params: { id } })} label="Edit" />
        {!p.is_self && <IconButton icon={<Trash2 size={18} color={c.red} />} label="Delete" onPress={() => confirm(`Delete ${p.name}?`, 'Only people without any transactions can be deleted.', 'Delete', () => { if (act(() => (R.deletePerson(id), true), 'Person deleted')) goBack(); })} />}
      </Row>}>
      <Card>
        <Row gap={space.md}>
          <Avatar name={p.name} uri={p.image_uri} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={[type.heading, { color: c.text }]}>{p.name}</Text>
            {p.phone ? <Text style={[type.caption, { color: c.sub }]}>{p.phone}</Text> : null}
            <Text style={[type.caption, { color: c.faint }]}>Added {fmtDate(p.created_at.slice(0, 10))}</Text>
          </View>
          {p.phone ? <IconButton icon={<Phone size={18} color={c.primary} />} label={`Call ${p.name}`} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/[^\d+]/g, '')}`).catch(showError)} /> : null}
        </Row>
        {!!p.notes && <Text style={[type.body, { color: c.sub, marginTop: space.md }]}>{p.notes}</Text>}
      </Card>

      {!p.is_self && (
        <Section title="Personal ledger">
          <Card>
            <Row gap={space.lg}><Stat label="Owes you" v={totals.receivable} currency={cur} color={c.green} signed /><Stat label="You owe" v={-totals.payable} currency={cur} color={c.red} signed /></Row>
            <Row style={{ marginTop: space.md }}>
              <Button small title="Give" icon={<ArrowUpRight size={16} color="#fff" />} onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'lend', personId: id } })} style={{ flex: 1 }} />
              <Button small variant="secondary" title="Borrow" icon={<ArrowDownLeft size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'borrow', personId: id } })} style={{ flex: 1 }} />
            </Row>
          </Card>
        </Section>
      )}

      <Section title="Groups">
        {groups.length === 0 ? <Card><Text style={[type.body, { color: c.sub }]}>Not in any group yet.</Text></Card> : (
          <ListCard>
            {groups.map((g, i) => (
              <View key={g.group_id}>
                {i > 0 && <Divider />}
                <Row gap={space.md} style={{ paddingVertical: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: g.color + '22', alignItems: 'center', justifyContent: 'center' }}><GroupIcon name={g.icon} color={g.color} size={18} /></View>
                  <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]} numberOfLines={1} onPress={() => router.push(`/group/${g.group_id}`)}>{g.name}</Text>
                  <Signed v={g.balance} currency={g.currency} />
                </Row>
              </View>
            ))}
          </ListCard>
        )}
      </Section>

      <Section title="Recent activity" action={hist.length ? 'Statement PDF' : undefined} onAction={() => exportPdf(personReportBlocks(id, cur), { scope: 'person', groupId: null }).catch(showError)}>
        {hist.length ? <ListCard>{hist.map((r) => <TxnRow key={r.src + r.id} r={r} />)}</ListCard> : <Empty art="list" title="No activity" body="Transactions involving this person will appear here." />}
      </Section>
      {hist.length >= limit && <Button variant="secondary" small title="Load more" onPress={() => setLimit(limit + 50)} />}
      {hist.length > 0 && <Button variant="ghost" title="Statement PDF" icon={<FileText size={16} color={c.primary} />} onPress={() => exportPdf(personReportBlocks(id, cur), { scope: 'person', groupId: null }).catch(showError)} />}
    </Screen>
  );
}
