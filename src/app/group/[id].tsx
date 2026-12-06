import React, { useMemo, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus, Handshake, Share2, MoreHorizontal, Pencil, FileText, Archive, ArchiveRestore, Trash2, RotateCcw, Search, SlidersHorizontal, X } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Hero, Stat, Button, Segmented, Section, Card, Avatar, Row, Empty, IconButton, Sheet, ListRow, Divider, act, confirm, GroupIcon, AvatarStack, Money, showError, Signed, Chip, DateField } from '../../ui/kit';
import { TxnRow, ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import * as R from '../../db/repo';
import { settlementPlan } from '../../core/split';
import { formatMoney, sum } from '../../core/money';
import { periodRange } from '../../core/id';
import { fmtDate } from '../../state/settings';
import { groupReportBlocks } from '../../services/pdf';
import { openPdf as exportPdf } from '../../ui/pdfSheet';

type Tab = 'overview' | 'balances' | 'activity' | 'settlements';
/** Group expense filter. period: '' any | month | last | year | custom (from/to). */
type GF = { period?: string; from?: string; to?: string; types?: string[]; categories?: string[]; methods?: string[]; personId?: string };
const KINDS = [{ v: 'expense', l: 'Expenses' }, { v: 'settlement', l: 'Settlements' }, { v: 'refund', l: 'Refunds' }];
const PERIODS = [['', 'Any time'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['custom', 'Custom']];
const toHist = (f: GF, q: string): R.HistoryFilter => ({
  ...(f.period && f.period !== 'custom' ? periodRange(f.period) : { from: f.from, to: f.to }),
  types: f.types, categories: f.categories, methods: f.methods, personId: f.personId, q: q.trim() || undefined,
});
const countOf = (f: GF) => ['period', 'personId'].filter((k) => (f as any)[k]).length + [f.types, f.categories, f.methods].filter((x) => x?.length).length;
const flip = (xs: string[] | undefined, v: string) => (xs?.includes(v) ? xs.filter((x) => x !== v) : [...(xs ?? []), v]);

export default function GroupDetail() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>('overview');
  const [more, setMore] = useState(false);
  const [limit, setLimit] = useState(60);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [gf, setGf] = useState<GF>({});
  const [draft, setDraft] = useState<GF>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const hf = useMemo(() => toHist(gf, q), [gf, q]);
  const nFilters = countOf(gf) + (q.trim() ? 1 : 0);
  const { data } = useData(() => {
    const g = R.getGroup(id);
    if (!g) return null;
    const members = R.groupMembers(id);
    const bal = R.groupBalances(id);
    return { g, members, bal, stats: R.groupStats(id), contrib: new Map(R.groupContributions(id).map((x) => [x.person_id, x])), plan: settlementPlan(bal), hist: R.listHistory({ ...hf, groupId: id }, limit, 0), all: nFilters ? R.listHistory({ ...hf, groupId: id }, 1e6, 0) : null, overview: R.listHistory({ groupId: id }, 5, 0), self: R.getSelf()?.id,
      cats: [...R.CATEGORIES.map((k) => ({ id: k.id, name: k.name })), ...R.customCategories().map((x) => ({ id: x, name: x }))] };
  }, [id, limit, hf, nFilters]);
  const draftCount = useMemo(() => (filterOpen ? R.listHistory({ ...toHist(draft, q), groupId: id }, 1e6, 0).length : 0), [filterOpen, draft, q, id]);

  if (data === null) return <Screen title="Group"><Empty art="group" title="Group not found" body="It may have been deleted." cta="Back to groups" onCta={() => router.replace('/groups')} /></Screen>;
  if (!data) return <Screen title="Group"><View /></Screen>;
  const { g, members, bal, stats, plan, hist, self, contrib, all, overview, cats } = data;
  const name = (pid: string) => (pid === self ? 'You' : members.find((m) => m.id === pid)?.name ?? '?');
  const my = self ? bal[self] ?? 0 : 0;
  const m = (v: number) => formatMoney(v, g.currency);

  // Human-readable summary of the active filter (PDF subtitle).
  const filterLabel = () => {
    const parts: string[] = [];
    const p = PERIODS.find(([v]) => v === (gf.period ?? ''));
    if (gf.period === 'custom') parts.push(`${gf.from ? fmtDate(gf.from) : 'Start'} – ${gf.to ? fmtDate(gf.to) : 'Today'}`); else if (gf.period && p) parts.push(p[1]);
    if (gf.types?.length) parts.push(gf.types.map((t) => KINDS.find((k) => k.v === t)?.l ?? t).join(', '));
    if (gf.categories?.length) parts.push(gf.categories.map(R.categoryName).join(', '));
    if (gf.methods?.length) parts.push('Paid with ' + gf.methods.join(', '));
    if (gf.personId) parts.push('Involving ' + name(gf.personId));
    if (q.trim()) parts.push(`“${q.trim()}”`);
    return parts.join(' · ');
  };
  const pdf = async (filtered = false) => { setBusy(true); try { await exportPdf(filtered ? groupReportBlocks(id, hf, filterLabel()) : groupReportBlocks(id), { scope: 'group', groupId: id }); } catch (e) { showError(e); } finally { setBusy(false); } };
  const fRows = all ?? hist;
  const fSpent = sum(fRows.filter((r) => r.status !== 'cancelled').map((r) => (r.type === 'expense' ? r.amount : r.type === 'refund' ? -r.amount : 0)));
  const fSettled = sum(fRows.filter((r) => r.status !== 'cancelled' && r.type === 'settlement').map((r) => r.amount));
  const clearFilters = () => { setGf({}); setQ(''); setLimit(60); };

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
          <Section title="Recent activity" action={overview.length ? 'See all' : undefined} onAction={() => setTab('activity')}>
            {overview.length ? <ListCard>{overview.map((r) => <TxnRow key={r.id} r={r} />)}</ListCard>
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

      {tab === 'activity' && (
        <>
          <Row gap={space.sm}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12 }}>
              <Search size={18} color={c.faint} />
              <TextInput value={q} onChangeText={(t) => { setQ(t); setLimit(60); }} placeholder="Search expenses" placeholderTextColor={c.faint} style={[type.body, { flex: 1, minWidth: 0, color: c.text, paddingVertical: 11 }]} accessibilityLabel="Search group expenses" />
              {!!q && <IconButton icon={<X size={16} color={c.sub} />} onPress={() => setQ('')} label="Clear search" />}
            </View>
            <View>
              <IconButton icon={<SlidersHorizontal size={20} color={countOf(gf) ? '#fff' : c.text} />} tint={countOf(gf) ? c.primary : undefined} onPress={() => { setDraft(gf); setFilterOpen(true); }} label="Filter expenses" />
              {countOf(gf) > 0 && <View style={{ position: 'absolute', top: -4, right: -4, backgroundColor: c.orange, borderRadius: 9, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{countOf(gf)}</Text></View>}
            </View>
          </Row>
          {nFilters > 0 && (
            <Card>
              <Row>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[type.caption, { color: c.sub }]} numberOfLines={2}>{filterLabel()}</Text>
                  <Text style={[type.bodyStrong, { color: c.text }]}>{fRows.length} entr{fRows.length === 1 ? 'y' : 'ies'} · Spent {m(fSpent)}{fSettled ? ` · Settled ${m(fSettled)}` : ''}</Text>
                </View>
                <Button small variant="ghost" title="Clear" onPress={clearFilters} />
              </Row>
              <Button small variant="secondary" title={busy ? 'Preparing PDF…' : 'PDF of these results'} icon={<FileText size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => pdf(true)} disabled={!fRows.length || busy} style={{ marginTop: space.md }} />
            </Card>
          )}
          {hist.length ? (
            <>
              <ListCard>{hist.map((r) => <TxnRow key={r.id} r={r} />)}</ListCard>
              {hist.length >= limit && <Button variant="ghost" title="Load more" onPress={() => setLimit(limit + 100)} />}
            </>
          ) : nFilters ? <Empty art="list" title="No matches" body="Try changing the filters or search." cta="Clear filters" onCta={clearFilters} />
            : <Empty title="No expenses yet" body="Every expense in this group will appear here." art="list" />}
          {!g.archived && <Button variant="secondary" small title="Record a refund" icon={<RotateCcw size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => router.push({ pathname: '/expense', params: { groupId: id, kind: 'refund' } })} />}
        </>
      )}

      {tab === 'settlements' && (() => {
        const s = R.listHistory({ groupId: id, types: ['settlement'] }, limit, 0);
        return s.length ? <ListCard>{s.map((r) => <TxnRow key={r.id} r={r} />)}</ListCard> : <Empty title="No settlements yet" body="When someone pays back, record it with “Settle up”." art="list" />;
      })()}

      <Sheet visible={filterOpen} onClose={() => setFilterOpen(false)} title="Filter expenses"
        footer={<Row><Button variant="secondary" title="Reset" onPress={() => setDraft({})} style={{ flex: 1 }} /><Button title={draftCount ? `Show ${draftCount} result${draftCount > 1 ? 's' : ''}` : 'No matches'} onPress={() => { setGf(draft); setLimit(60); setFilterOpen(false); }} style={{ flex: 1.4 }} /></Row>}>
        <Section title="Period">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{PERIODS.map(([v, l]) => <Chip key={v} label={l} selected={(draft.period ?? '') === v} onPress={() => setDraft({ ...draft, period: v || undefined })} />)}</View>
          {draft.period === 'custom' && <Row><View style={{ flex: 1 }}><DateField label="From" value={draft.from ?? null} optional onChange={(v) => setDraft({ ...draft, from: v ?? undefined })} /></View><View style={{ flex: 1 }}><DateField label="To" value={draft.to ?? null} optional onChange={(v) => setDraft({ ...draft, to: v ?? undefined })} /></View></Row>}
        </Section>
        <Section title="Type">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{KINDS.map((k) => <Chip key={k.v} label={k.l} selected={!!draft.types?.includes(k.v)} onPress={() => setDraft({ ...draft, types: flip(draft.types, k.v) })} />)}</View>
        </Section>
        <Section title="Paid with">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{R.PAYMENT_METHODS.map((x) => <Chip key={x} label={x} selected={!!draft.methods?.includes(x)} onPress={() => setDraft({ ...draft, methods: flip(draft.methods, x) })} />)}</View>
        </Section>
        <Section title="Category">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map((k) => <Chip key={k.id} label={k.name} selected={!!draft.categories?.includes(k.id)} onPress={() => setDraft({ ...draft, categories: flip(draft.categories, k.id) })} />)}</View>
        </Section>
        <Section title="Member involved">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{members.map((x) => <Chip key={x.id} label={name(x.id)} selected={draft.personId === x.id} onPress={() => setDraft({ ...draft, personId: draft.personId === x.id ? undefined : x.id })} />)}</View>
        </Section>
      </Sheet>

      <Sheet visible={more} onClose={() => setMore(false)} title={g.name}>
        <View>
          <ListRow icon={<Pencil size={18} color={c.text} />} title="Edit group & members" onPress={() => { setMore(false); router.push({ pathname: '/group/edit', params: { id } }); }} />
          <Divider />
          <ListRow icon={<Share2 size={18} color={c.text} />} title="Share group" sub="Bluetooth, Nearby/AirDrop, file, CSV or PDF" onPress={() => { setMore(false); router.push({ pathname: '/share', params: { groupId: id } }); }} />
          <Divider />
          <ListRow icon={<FileText size={18} color={c.text} />} title={busy ? 'Preparing PDF…' : 'Group report (PDF)'} sub="Balances, settlements and every transaction" onPress={() => { setMore(false); pdf(); }} />
          <Divider />
          <ListRow icon={<SlidersHorizontal size={18} color={c.text} />} title="Filter & export" sub="Filter by date, category, payment method or member, then share a PDF" onPress={() => { setMore(false); setTab('activity'); setDraft(gf); setFilterOpen(true); }} />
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
