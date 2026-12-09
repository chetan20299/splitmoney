import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { router } from 'expo-router';
import { useTheme, type, space, radius } from './theme';
import { Badge, Card, GroupIcon, TxnIcon, AvatarStack, Row, tap, Signed } from './kit';
import { formatMoney } from '../core/money';
import { fmtDate, useSettings } from '../state/settings';
import { HistoryRow, GroupSummary, loanOfPayment, categoryName } from '../db/repo';

const KIND: Record<string, string> = {
  expense: 'Expense', settlement: 'Settlement', refund: 'Refund', adjustment: 'Adjustment', lend: 'Lent', borrow: 'Borrowed', credit: 'Credit', debit: 'Debit',
  advance: 'Advance', custom: 'Personal', repayment: 'Repayment', adjustment_p: 'Adjustment',
};

export function TxnRow({ r }: { r: HistoryRow }) {
  const c = useTheme();
  const cur = r.currency ?? useSettings.getState().currency;
  const open = () => { tap(); r.src === 'txn' ? router.push(`/txn/${r.id}`) : r.src === 'loan' ? router.push(`/loan/${r.id}`) : router.push(`/loan/${loanOfPayment(r.id)}`); };
  const isSettle = r.type === 'settlement' || r.src === 'payment';
  const amtColor = r.status === 'cancelled' ? c.faint : isSettle ? c.blue : r.my_net > 0 ? c.green : r.my_net < 0 ? c.red : c.text;
  const mine = r.src === 'txn' && r.status !== 'cancelled' && !isSettle && r.my_net !== 0
    ? `${r.my_net > 0 ? 'You get' : 'You owe'} ${formatMoney(r.my_net, cur, { sign: true })}` : null;
  const sign = isSettle || r.status === 'cancelled' || r.my_net === 0 ? '' : r.my_net > 0 ? '+' : '−';
  return (
    <Pressable onPress={open} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, opacity: pressed ? 0.6 : 1 }]}
      accessibilityRole="button" accessibilityLabel={`${r.description}, ${formatMoney(r.amount, cur)}, ${r.status}`}>
      <TxnIcon type={r.type} status={r.status} myNet={r.my_net} color={r.color} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[type.bodyStrong, { color: c.text }, r.status === 'cancelled' && { textDecorationLine: 'line-through', color: c.sub }]} numberOfLines={1}>{r.description}</Text>
        <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{r.ctx} · {fmtDate(r.date)} · {r.type === 'expense' && r.category ? categoryName(r.category) : KIND[r.type] ?? r.type}{r.method ? ` · ${r.method}` : ''}{r.orig ? ` · ${r.orig}` : ''}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '42%' }}>
        <Text style={[type.amount, { color: amtColor }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{sign}{formatMoney(r.amount, cur)}</Text>
        {mine ? <Text style={[type.caption, { color: r.my_net > 0 ? c.green : c.red, fontSize: 11, fontWeight: '700' }]} numberOfLines={1}>{mine}</Text>
          : <Badge status={r.status === 'overdue' ? 'overdue' : r.status} />}
      </View>
    </Pressable>
  );
}


export function GroupCard({ g, names, delay }: { g: GroupSummary; names: string[]; delay?: number }) {
  const c = useTheme();
  return (
    <Card onPress={() => router.push(`/group/${g.id}`)} delay={delay}>
      <Row gap={space.md}>
        <View style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: g.color + (c.dark ? '33' : '1F'), alignItems: 'center', justifyContent: 'center' }}>
          <GroupIcon name={g.icon} color={g.color} size={24} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={[type.heading, { color: c.text }]} numberOfLines={1}>{g.name}</Text>
          <Row><AvatarStack names={names} size={22} /><Text style={[type.caption, { color: c.sub, marginLeft: 6 }]} numberOfLines={1}>{g.members} members</Text></Row>
        </View>
        <View style={{ alignItems: 'flex-end', maxWidth: '40%' }}>
          {g.my_balance === 0 ? (
            <Text style={[type.caption, { color: g.unsettled ? c.orange : c.blue, fontWeight: '700' }]}>{g.unsettled ? 'Others pending' : 'Settled up'}</Text>
          ) : (
            <>
              <Text style={[type.caption, { color: c.sub }]}>{g.my_balance > 0 ? 'You get' : 'You owe'}</Text>
              <Signed v={g.my_balance} currency={g.currency} />
            </>
          )}
        </View>
      </Row>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderColor: c.border }}>
        <Text style={[type.caption, { color: c.sub }]}>Total spent <Text style={{ color: c.text, fontWeight: '700' }}>{formatMoney(g.total_spent, g.currency)}</Text></Text>
        <Text style={[type.caption, { color: c.sub }]}>{g.last_activity ? `Active ${fmtDate(g.last_activity)}` : 'No activity yet'}</Text>
      </View>
    </Card>
  );
}

export function ListCard({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <View style={{ backgroundColor: c.card, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs, borderWidth: c.dark ? 1 : 0, borderColor: c.border }}>{children}</View>;
}
