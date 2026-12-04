import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Handshake, Share2, MoreHorizontal, Pencil, FileText, Archive, ArchiveRestore, Trash2, RotateCcw } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Hero, Stat, Button, Segmented, Section, Card, Avatar, Row, Empty, IconButton, Sheet, ListRow, Divider, act, confirm, GroupIcon, AvatarStack, Money, showError, Signed } from '../../ui/kit';
import { TxnRow, ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import * as R from '../../db/repo';
import { settlementPlan } from '../../core/split';
import { formatMoney } from '../../core/money';
import { groupReportBlocks } from '../../services/pdf';
import { openPdf as exportPdf } from '../../ui/pdfSheet';

type Tab = 'overview' | 'balances' | 'activity' | 'settlements';

export default function GroupDetail() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>('overview');
  const [more, setMore] = useState(false);
  const [limit, setLimit] = useState(60);
  const [busy, setBusy] = useState(false);
  const { data } = useData(() => {
    const g = R.getGroup(id);
    if (!g) return null;
    const members = R.groupMembers(id);
    const bal = R.groupBalances(id);
    return { g, members, bal, stats: R.groupStats(id), contrib: new Map(R.groupContributions(id).map((x) => [x.person_id, x])), plan: settlementPlan(bal), hist: R.listHistory({ groupId: id }, limit, 0), self: R.getSelf()?.id };
  }, [id, limit]);

  if (data === null) return <Screen title="Group"><Empty art="group" title="Group not found" body="It may have been deleted." cta="Back to groups" onCta={() => router.replace('/groups')} /></Screen>;
  if (!data) return <Screen title="Group"><View /></Screen>;
  const { g, members, bal, stats, plan, hist, self, contrib } = data;
  const name = (pid: string) => (pid === self ? 'You' : members.find((m) => m.id === pid)?.name ?? '?');
  const my = self ? bal[self] ?? 0 : 0;
  const m = (v: number) => formatMoney(v, g.currency);

  const pdf = async () => { setBusy(true); try { await exportPdf(groupReportBlocks(id), { scope: 'group', groupId: id }); } catch (e) { showError(e); } finally { setBusy(false); } };

  return (
    <Screen title={g.name} subtitle={`${members.length} members${g.archived ? ' · Archived' : ''}`}
      right={<IconButton icon={<MoreHorizontal size={20} color={c.text} />} onPress={() => setMore(true)} label="More options" />}
      footer={!g.archived ? (
        <Row>
          <Button title="Add expense" icon={<Plus size={18} color="#fff" />} onPress={() => router.push({ pathname: '/expense', params: { groupId: id } })} style={{ flex: 1.4 }} />
          <Button title="Settle up" variant="secondary" icon={<Handshake size={18} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/settle', params: { groupId: id } })} style={{ flex: 1 }} disabled={plan.length === 0} />
        </Row>
      ) : <Button title="Restore group" variant="secondary" onPress={() => act(() => R.setGroupArchived(id, false), 'Group restored')} />}>
      <Hero from={g.color === '#172554' ? undefined : '#172554'} to={g.color}>
        <Row gap={space.md}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}><GroupIcon name={g.icon} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={[type.caption, { color: 'rgba(255,255,255,0.8)' }]}>{my === 0 ? 'Your balance' : my > 0 ? 'You will get back' : 'You owe in total'}</Text>
            <Money v={my} currency={g.currency} size="title" color="#fff" signed={my !== 0} />
          </View>
          <AvatarStack names={members.map((x) => x.name)} />
        </Row>
        <Row gap={space.lg}>
          <Stat label="Total spent" v={stats.spent} currency={g.currency} onDark />
          <Stat label="Settled" v={stats.settled} currency={g.currency} onDark />
        </Row>
      </Hero>

      <Segmented value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'balances', label: 'Balances' }, { value: 'activity', label: 'Expenses' }, { value: 'settlements', label: 'Settled' }]} />

      {tab === 'overview' && (
        <>
          <Section title="Suggested settlements">
            {plan.length === 0 ? (
              <Card><Row gap={space.md}><Handshake size={22} color={c.blue} /><Text style={[type.body, { color: c.text, flex: 1 }]}>{stats.count ? 'Everyone is settled up. 🎉' : 'Add the first expense to see who owes whom.'}</Text></Row></Card>
            ) : (
              <ListCard>
                {plan.map((p, i) => (
                  <View key={i}>
                    {i > 0 && <Divider />}
                    <Row gap={space.sm} style={{ paddingVertical: 12 }}>
                      <Avatar name={name(p.from)} size={32} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{name(p.from)} <Text style={{ color: c.sub, fontWeight: '400' }}>pays</Text> {name(p.to)}</Text>
                        <Text style={[type.amount, { color: p.from === self ? c.red : p.to === self ? c.green : c.orange }]}>{p.from === self ? '−' : p.to === self ? '+' : ''}{m(p.amount)}</Text>
                      </View>
                      <Button small variant="secondary" title="Settle" onPress={() => router.push({ pathname: '/settle', params: { groupId: id, from: p.from, to: p.to, amount: String(p.amount) } })} />
                    </Row>
                  </View>
                ))}
              </ListCard>
            )}
          </Section>
          <Section title="Recent activity" action={hist.length ? 'See all' : undefined} onAction={() => setTab('activity')}>
            {hist.length ? <ListCard>{hist.slice(0, 5).map((r) => <TxnRow key={r.id} r={r} />)}</ListCard>
              : <Empty title="No expenses yet" body="Tap “Add expense” to split your first bill." art="list" />}
          </Section>
          {!!g.description && <Card><Text style={[type.body, { color: c.sub }]}>{g.description}</Text></Card>}
        </>
      )}

      {tab === 'balances' && (
        <ListCard>
          {members.map((mm, i) => {
            const v = bal[mm.id] ?? 0, cc = contrib.get(mm.id);
            return (
              <View key={mm.id}>
                {i > 0 && <Divider />}
                <Row gap={space.md} style={{ paddingVertical: 12 }}>
                  <Avatar name={mm.name} uri={mm.image_uri} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1} onPress={() => router.push(`/person/${mm.id}`)}>{mm.is_self ? 'You' : mm.name}</Text>
                    <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>Paid {m(cc?.paid ?? 0)} · Share {m(cc?.share ?? 0)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[type.caption, { color: c.sub }]}>{v > 0 ? 'Gets back' : v < 0 ? 'Owes' : 'Settled'}</Text>
                    <Signed v={v} currency={g.currency} />
                  </View>
                </Row>
              </View>
            );
          })}
        </ListCard>
      )}

      {tab === 'activity' && (hist.length ? (
        <>
          <ListCard>{hist.map((r) => <TxnRow key={r.id} r={r} />)}</ListCard>
          {hist.length >= limit && <Button variant="ghost" title="Load more" onPress={() => setLimit(limit + 100)} />}
          <Button variant="secondary" small title="Record a refund" icon={<RotateCcw size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/expense', params: { groupId: id, kind: 'refund' } })} />
        </>
      ) : <Empty title="No expenses yet" body="Every expense in this group will appear here." art="list" />)}

      {tab === 'settlements' && (() => {
        const s = hist.filter((r) => r.type === 'settlement');
        return s.length ? <ListCard>{s.map((r) => <TxnRow key={r.id} r={r} />)}</ListCard> : <Empty title="No settlements yet" body="When someone pays back, record it with “Settle up”." art="list" />;
      })()}

      <Sheet visible={more} onClose={() => setMore(false)} title={g.name}>
        <View>
          <ListRow icon={<Pencil size={18} color={c.text} />} title="Edit group & members" onPress={() => { setMore(false); router.push({ pathname: '/group/edit', params: { id } }); }} />
          <Divider />
          <ListRow icon={<Share2 size={18} color={c.text} />} title="Share group" sub="Bluetooth, Nearby/AirDrop, file, CSV or PDF" onPress={() => { setMore(false); router.push({ pathname: '/share', params: { groupId: id } }); }} />
          <Divider />
          <ListRow icon={<FileText size={18} color={c.text} />} title={busy ? 'Preparing PDF…' : 'Group report (PDF)'} sub="Balances, settlements and every transaction" onPress={() => { setMore(false); pdf(); }} />
          <Divider />
          <ListRow icon={g.archived ? <ArchiveRestore size={18} color={c.text} /> : <Archive size={18} color={c.text} />} title={g.archived ? 'Restore group' : 'Archive group'}
            sub={g.archived ? undefined : 'Hide it from your active list. Balances are kept.'}
            onPress={() => { setMore(false); act(() => R.setGroupArchived(id, !g.archived), g.archived ? 'Group restored' : 'Group archived'); }} />
          <Divider />
          <ListRow danger icon={<Trash2 size={18} color={c.red} />} title="Delete group" sub="Removes the group and all its transactions"
            onPress={() => { setMore(false); confirm(`Delete “${g.name}”?`, `This permanently deletes ${stats.count} transaction(s) in this group. Other groups and personal records are not affected. Consider exporting a backup first.`, 'Delete', () => { if (act(() => (R.deleteGroup(id), true), 'Group deleted')) router.replace('/groups'); }); }} />
        </View>
      </Sheet>
    </Screen>
  );
}
