import React, { useState } from 'react';
import { FlatList, View, Text, TextInput } from 'react-native';
import { router } from 'expo-router';
import { UserPlus, Search } from '../ui/icons';
import { useTheme, type, space, radius } from '../ui/theme';
import { Screen, Avatar, Row, Empty, IconButton, Card, Signed } from '../ui/kit';
import { useData } from '../state/useData';
import { listPeopleWithBalances } from '../db/repo';
import { useSettings } from '../state/settings';

const PAGE = 30;

export default function People() {
  const c = useTheme();
  const cur = useSettings((s) => s.currency);
  const [q, setQ] = useState('');
  const [pages, setPages] = useState(1);
  const { data } = useData(() => listPeopleWithBalances(q, PAGE * pages), [q, pages]);
  const list = data ?? [];
  return (
    <Screen title="People" subtitle={q ? undefined : `${list.length}${list.length >= PAGE * pages ? '+' : ''} people`} scroll={false}
      right={<IconButton icon={<UserPlus size={20} color="#fff" />} tint={c.primary} onPress={() => router.push('/person/edit')} label="Add person" />}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12 }}>
          <Search size={18} color={c.faint} />
          <TextInput value={q} onChangeText={(t) => { setQ(t); setPages(1); }} placeholder="Search people" placeholderTextColor={c.faint} style={[type.body, { flex: 1, color: c.text, paddingVertical: 12 }]} accessibilityLabel="Search people" />
        </View>
      </View>
      <FlatList data={list} keyExtractor={(p) => p.id} onEndReachedThreshold={0.5} onEndReached={() => { if (list.length >= PAGE * pages) setPages(pages + 1); }} contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.sm, paddingBottom: 40 }}
        renderItem={({ item: p }) => {
          const net = p.loan_balance; // personal ledger with you (group balances are per group, shown on their profile)
          return (
            <Card onPress={() => router.push(`/person/${p.id}`)}>
              <Row gap={space.md}>
                <Avatar name={p.name} uri={p.image_uri} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{p.name}{p.is_self ? ' (You)' : ''}</Text>
                  <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>{p.groups} group{p.groups === 1 ? '' : 's'}{p.phone ? ` · ${p.phone}` : ''}</Text>
                </View>
                {!p.is_self && p.loan_balance !== 0 && (
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[type.caption, { color: c.sub }]}>{net > 0 ? 'Owes you' : 'You owe'}</Text>
                    <Signed v={net} currency={cur} />
                  </View>
                )}
              </Row>
            </Card>
          );
        }}
        ListEmptyComponent={<Empty art="people" title={q ? 'No one found' : 'No people yet'} body="Add friends, family or colleagues. They don't need the app." cta={q ? undefined : 'Add person'} onCta={() => router.push('/person/edit')} />}
      />
    </Screen>
  );
}
