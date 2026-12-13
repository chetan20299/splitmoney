import React, { useState } from 'react';
import { FlatList, View, Text, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Plus, Contact, Lock, EyeOff } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Segmented, Empty, IconButton, Button, ErrorState, Sheet, Row, act, confirm, useToast } from '../../ui/kit';
import { GroupCard } from '../../ui/rows';
import { PinPad } from '../../ui/pin';
import { useData } from '../../state/useData';
import { useHiddenUnlock } from '../../state/hidden';
import { listGroups, hasHiddenPin, checkHiddenPin, setHiddenPin } from '../../db/repo';
import { unlock } from '../../services/lock';

const PAGE = 20;
type Tab = 'active' | 'hidden' | 'archived';

export default function GroupsScreen() {
  const c = useTheme();
  const [tab, setTab] = useState<Tab>('active');
  const [pages, setPages] = useState(1);
  const { unlocked, set: setUnlocked } = useHiddenUnlock();
  const [pinSheet, setPinSheet] = useState<null | { step: 'new' | 'confirm'; first?: string }>(null);
  const pinOn = hasHiddenPin();
  const locked = tab === 'hidden' && pinOn && !unlocked;
  const { data, error, reload } = useData(() => (locked ? [] : listGroups(tab === 'archived', PAGE * pages, tab === 'hidden')), [tab, pages, locked]);

  const forgot = async () => {
    // With App lock on, only the phone's owner (fingerprint / face / screen lock) can reset it.
    if (!(await unlock())) return;
    confirm('Reset the PIN?', 'The Hidden tab opens without a PIN until you set a new one. Hidden groups stay hidden.', 'Reset', () => { act(() => setHiddenPin(null), 'PIN removed'); setUnlocked(true); reload(); });
  };
  const pinDone = (pin: string) => {
    if (!pinSheet) return;
    if (pinSheet.step === 'new') { setPinSheet({ step: 'confirm', first: pin }); return; }
    if (pin !== pinSheet.first) { useToast.getState().show('PINs did not match, try again', 'error'); setPinSheet({ step: 'new' }); return false; }
    if (act(() => (setHiddenPin(pin), true), 'PIN set: Hidden groups are locked')) { setPinSheet(null); setUnlocked(true); reload(); }
  };

  return (
    <Screen title="Groups" back={false} large scroll={false}
      right={<View style={{ flexDirection: 'row', gap: 8 }}>
        <IconButton icon={<Contact size={20} color={c.text} />} onPress={() => router.push('/people')} label="People" />
        <IconButton icon={<Plus size={22} color="#fff" />} tint={c.primary} onPress={() => router.push('/group/edit')} label="New group" />
      </View>}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
        <Segmented value={tab} onChange={(t) => { setTab(t); setPages(1); }} options={[{ value: 'active', label: 'Active' }, { value: 'hidden', label: 'Hidden' }, { value: 'archived', label: 'Archived' }]} />
      </View>
      {locked ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <PinPad title="Hidden groups" sub="Enter your 4-digit PIN" onDone={(pin) => { if (!checkHiddenPin(pin)) return false; setUnlocked(true); }}
            footer={<Button variant="ghost" small title="Forgot PIN?" onPress={forgot} />} />
        </ScrollView>
      ) : error ? <ErrorState message={error} onRetry={reload} /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(g) => g.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, gap: space.md, paddingBottom: 40 }}
          ListHeaderComponent={tab === 'hidden' ? (
            <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.primarySoft, gap: space.sm, marginBottom: space.sm }}>
              <Row gap={space.sm}>
                <EyeOff size={18} color={c.primary} />
                <Text style={[type.caption, { color: c.text, flex: 1 }]}>Hidden groups and their expenses show only here and inside the group: never on Home, in activity, reports or reminders.</Text>
              </Row>
              <Row>
                {pinOn ? (
                  <>
                    <Button small variant="secondary" title="Lock now" icon={<Lock size={14} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={() => setUnlocked(false)} style={{ flex: 1 }} />
                    <Button small variant="secondary" title="Change PIN" onPress={() => setPinSheet({ step: 'new' })} style={{ flex: 1 }} />
                    <Button small variant="ghost" title="Remove PIN" onPress={() => confirm('Remove the PIN?', 'Anyone using this phone can then open Hidden groups.', 'Remove', () => { act(() => setHiddenPin(null), 'PIN removed'); reload(); })} />
                  </>
                ) : <Button small title="Lock with a 4-digit PIN" icon={<Lock size={14} color="#fff" />} onPress={() => setPinSheet({ step: 'new' })} style={{ flex: 1 }} />}
              </Row>
            </View>
          ) : undefined}
          renderItem={({ item, index }) => <GroupCard g={item} names={item.member_names?.split('|') ?? []} delay={Math.min(index, 6) * 40} />}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if ((data?.length ?? 0) >= PAGE * pages) setPages(pages + 1); }}
          ListEmptyComponent={tab === 'active'
            ? <Empty art="group" title="No groups yet" body="Groups keep expenses for a trip, home or team together — each with its own balances." cta="Create group" onCta={() => router.push('/group/edit')} />
            : tab === 'hidden' ? <Empty art="list" title="No hidden groups" body="Open a group, tap ⋯ and choose Hide group. It then shows only here." />
              : <Empty art="list" title="Nothing archived" body="Archive a settled group to tidy up. You can restore it any time." />}
          ListFooterComponent={data?.length && tab === 'active' ? <Button variant="ghost" title="Manage people" onPress={() => router.push('/people')} /> : undefined}
        />
      )}
      <Sheet visible={!!pinSheet} onClose={() => setPinSheet(null)} title={pinOn ? 'Change PIN' : 'Set a PIN'}>
        {pinSheet && <PinPad key={pinSheet.step} title={pinSheet.step === 'new' ? 'Choose a 4-digit PIN' : 'Enter it again'} sub="Needed to open Hidden groups. It stays on this phone and is never in backups." onDone={pinDone} />}
      </Sheet>
    </Screen>
  );
}
