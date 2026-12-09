import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SplitSquareHorizontal, UsersRound, UserPlus, ArrowUpRight, ArrowDownLeft, Settings as Gear, Download } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Hero, Stat, QuickAction, Section, Card, Empty, Logo, Row, IconButton, Money, Progress, Skeleton, ErrorState, GroupIcon, Signed, headerTop } from '../../ui/kit';
import { TxnRow, GroupCard, ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import { useSettings } from '../../state/settings';
import { dashboard, listHistory, listSpends, spendIn } from '../../db/repo';
import { periodOf, today } from '../../core/id';
import { sum } from '../../core/money';
import { ChartPie } from '../../ui/icons';
import { formatMoney } from '../../core/money';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function HomeScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const cur = useSettings((s) => s.currency);
  const { data: d, error, reload } = useData(() => {
    const month = periodOf('month', 0), spends = listSpends(month.from, month.to);
    return { dash: dashboard(cur), recent: listHistory({}, 6, 0), spentMonth: sum(spends.map((x) => spendIn(x, cur))), spentToday: sum(spends.filter((x) => x.date === today()).map((x) => spendIn(x, cur))) };
  }, [cur]);
  const firstName = d?.dash.self?.name.split(' ')[0] ?? '';
  const startExpense = () => (d?.dash.groups.length ? router.push('/expense') : router.push({ pathname: '/group/edit', params: { hint: 'expense' } }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      {/* Fixed, solid header outside the scroll view with extra room under the status bar/notch:
          content never scrolls up under the iPhone status bar, so the system edge blur only covers plain background. */}
      <Row gap={space.md} style={{ paddingHorizontal: space.lg, paddingTop: headerTop(insets.top), paddingBottom: space.md, backgroundColor: c.bg, zIndex: 1 }}>
          <Logo size={40} />
          <View style={{ flex: 1 }}>
            <Text style={[type.caption, { color: c.sub }]}>{greet()}</Text>
            <Text style={[type.title, { color: c.text }]} numberOfLines={1}>{firstName || 'Welcome'}</Text>
          </View>
          <IconButton icon={<Download size={20} color={c.text} />} onPress={() => router.push('/receive')} label="Receive data" />
          <IconButton icon={<Gear size={20} color={c.text} />} onPress={() => router.push('/settings')} label="Settings" />
      </Row>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: space.xs, gap: space.xl, paddingBottom: 40 }}>

        {error ? <ErrorState message={error} onRetry={reload} /> : !d ? <Skeleton h={170} /> : (
          <>
            <Hero>
              {/* Groups only: personal lending has its own card below and is never mixed in here. */}
              <Text style={[type.micro, { color: 'rgba(255,255,255,0.75)' }]}>Group balance</Text>
              <Money v={d.dash.groupReceivable - d.dash.groupPayable} currency={cur} size="display" color="#fff" signed />
              <Row gap={space.lg}>
                <Stat label="You will receive" v={d.dash.groupReceivable} currency={cur} color="#6EE7B7" onDark signed />
                <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.2)' }} />
                <Stat label="You owe" v={-d.dash.groupPayable} currency={cur} color="#FCA5A5" onDark signed />
              </Row>
              <Text style={[type.caption, { color: 'rgba(255,255,255,0.8)' }]} numberOfLines={1}>Total group expenses <Text style={{ color: '#fff', fontWeight: '800' }}>{formatMoney(d.dash.totalExpenses, cur)}</Text> · {d.dash.groups.length} active group{d.dash.groups.length === 1 ? '' : 's'}</Text>
            </Hero>

            <Row gap={4} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <QuickAction icon={<SplitSquareHorizontal size={24} color={c.primary} />} color={c.primary} label="Split Expense" onPress={startExpense} />
              <QuickAction icon={<UsersRound size={24} color="#7C3AED" />} color="#7C3AED" label="Add Group" onPress={() => router.push('/group/edit')} />
              <QuickAction icon={<UserPlus size={24} color="#0891B2" />} color="#0891B2" label="Add Person" onPress={() => router.push('/person/edit')} />
              <QuickAction icon={<ArrowUpRight size={24} color={c.green} />} color={c.green} label="Give Money" onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'lend' } })} />
              <QuickAction icon={<ArrowDownLeft size={24} color={c.red} />} color={c.red} label="Borrow Money" onPress={() => router.push({ pathname: '/loan/edit', params: { type: 'borrow' } })} />
            </Row>

            {d.dash.groups.length === 0 && d.dash.personal.openCount === 0 ? (
              <Card><Empty art="group" title="Start your first group" body="Create a group for a trip, your flat or friends, add people, then split expenses in a tap." cta="Create a group" onCta={() => router.push('/group/edit')} /></Card>
            ) : (
              <>
                {d.dash.groups.some((g) => g.my_balance !== 0) && (
                  <Section title="Pending settlements" action="All groups" onAction={() => router.push('/groups')}>
                    <ListCard>
                      {d.dash.groups.filter((g) => g.my_balance !== 0).slice(0, 4).map((g) => (
                        <Row key={g.id} gap={space.md} style={{ paddingVertical: 12 }}>
                          <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: g.color + '22', alignItems: 'center', justifyContent: 'center' }}><GroupIcon name={g.icon} color={g.color} size={18} /></View>
                          <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]} numberOfLines={1} onPress={() => router.push(`/group/${g.id}`)}>{g.name}</Text>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={[type.caption, { color: c.sub }]}>{g.my_balance > 0 ? 'You get' : 'You owe'}</Text>
                            <Signed v={g.my_balance} currency={g.currency} />
                          </View>
                        </Row>
                      ))}
                    </ListCard>
                  </Section>
                )}

                {d.dash.groups.length > 0 && (
                  <Section title="Active groups" action="See all" onAction={() => router.push('/groups')}>
                    {d.dash.groups.slice(0, 2).map((g, i) => <GroupCard key={g.id} g={g} names={g.member_names?.split('|') ?? []} delay={i * 60} />)}
                  </Section>
                )}

                <Section title="Personal lending" action="Open" onAction={() => router.push('/personal')}>
                  <Card onPress={() => router.push('/personal')}>
                    <Row gap={space.lg}>
                      <Stat label="To receive" v={d.dash.personal.receivable} currency={cur} color={c.green} signed />
                      <Stat label="To pay" v={-d.dash.personal.payable} currency={cur} color={c.red} signed />
                    </Row>
                    {d.dash.personal.lent > 0 && (
                      <View style={{ marginTop: space.md, gap: 6 }}>
                        <Progress value={d.dash.personal.received / d.dash.personal.lent} />
                        <Text style={[type.caption, { color: c.sub }]}>{formatMoney(d.dash.personal.received, cur)} of {formatMoney(d.dash.personal.lent, cur)} lent has come back{d.dash.personal.overdueCount ? ` · ${d.dash.personal.overdueCount} overdue` : ''}</Text>
                      </View>
                    )}
                  </Card>
                </Section>
              </>
            )}

            <Section title="My spends" action="Open" onAction={() => router.push('/spends')}>
              <Card onPress={() => router.push('/spends')}>
                <Row gap={space.md}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#7C3AED22', alignItems: 'center', justifyContent: 'center' }}><ChartPie size={20} color="#7C3AED" /></View>
                  <Stat label="Today" v={-d.spentToday} currency={cur} color={d.spentToday ? c.red : c.text} signed={!!d.spentToday} />
                  <Stat label="This month" v={-d.spentMonth} currency={cur} color={d.spentMonth ? c.red : c.text} signed={!!d.spentMonth} />
                </Row>
                <Text style={[type.caption, { color: c.sub, marginTop: space.sm }]}>Your own spending, kept apart from groups and Personal. Tap to add or see charts.</Text>
              </Card>
            </Section>

            {d.recent.length > 0 && (
              <Section title="Recent activity" action="See all activity" onAction={() => router.push('/activity')}>
                <ListCard>{d.recent.map((r) => <TxnRow key={r.src + r.id} r={r} />)}</ListCard>
              </Section>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
