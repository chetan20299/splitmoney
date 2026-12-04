import React, { useState } from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { Plus, Contact } from '../../ui/icons';
import { useTheme, space } from '../../ui/theme';
import { Screen, Segmented, Empty, IconButton, Button, ErrorState } from '../../ui/kit';
import { GroupCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import { listGroups } from '../../db/repo';

const PAGE = 20;

export default function GroupsScreen() {
  const c = useTheme();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [pages, setPages] = useState(1);
  const { data, error, reload } = useData(() => listGroups(tab === 'archived', PAGE * pages), [tab, pages]);
  return (
    <Screen title="Groups" back={false} large scroll={false}
      right={<View style={{ flexDirection: 'row', gap: 8 }}>
        <IconButton icon={<Contact size={20} color={c.text} />} onPress={() => router.push('/people')} label="People" />
        <IconButton icon={<Plus size={22} color="#fff" />} tint={c.primary} onPress={() => router.push('/group/edit')} label="New group" />
      </View>}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
        <Segmented value={tab} onChange={(t) => { setTab(t); setPages(1); }} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />
      </View>
      {error ? <ErrorState message={error} onRetry={reload} /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(g) => g.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.md, paddingBottom: 40 }}
          renderItem={({ item, index }) => <GroupCard g={item} names={item.member_names?.split('|') ?? []} delay={Math.min(index, 6) * 40} />}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if ((data?.length ?? 0) >= PAGE * pages) setPages(pages + 1); }}
          ListEmptyComponent={tab === 'active'
            ? <Empty art="group" title="No groups yet" body="Groups keep expenses for a trip, home or team together — each with its own balances." cta="Create group" onCta={() => router.push('/group/edit')} />
            : <Empty art="list" title="Nothing archived" body="Archive a settled group to tidy up. You can restore it any time." />}
          ListFooterComponent={data?.length ? <Button variant="ghost" title="Manage people" onPress={() => router.push('/people')} /> : undefined}
        />
      )}
    </Screen>
  );
}
