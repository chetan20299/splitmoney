import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { router } from 'expo-router';
import Animated, { ZoomIn, FadeInDown } from 'react-native-reanimated';
import { Bluetooth, FolderOpen, Check, AlertTriangle, Lock } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, Row, Button, Chip, Section, Field, Avatar, Loader, act, showError, Divider, GroupIcon, T, Empty, goBack } from '../ui/kit';
import { pickBackupFile, isAndroid } from '../services/files';
import { parsePackage, ImportError } from '../core/exchange';
import { planImport, applyImport, defaultDecisions, ImportPlan, Decisions, ImportResult, GroupMode } from '../db/transfer';
import { formatMoney } from '../core/money';
import { fmtDate } from '../state/settings';
import { getSelf } from '../db/repo';

type St = { k: 'idle' } | { k: 'loading'; msg: string } | { k: 'password'; text: string; err?: string } | { k: 'preview'; plan: ImportPlan; dec: Decisions } | { k: 'done'; res: ImportResult } | { k: 'error'; msg: string };

export default function Receive() {
  const c = useTheme();
  const [st, setSt] = useState<St>({ k: 'idle' });
  const [pw, setPw] = useState('');
  const self = getSelf();

  const load = async (text: string, password?: string) => {
    setSt({ k: 'loading', msg: password ? 'Decrypting…' : 'Checking file…' });
    try {
      const pkg = await parsePackage(text, password);
      if (pkg === 'needs-password') return setSt({ k: 'password', text });
      const plan = planImport(pkg);
      setSt({ k: 'preview', plan, dec: defaultDecisions(plan) });
    } catch (e) {
      if (password && e instanceof ImportError && /password/i.test(e.message)) return setSt({ k: 'password', text, err: e.message });
      setSt({ k: 'error', msg: e instanceof ImportError ? e.message : 'This file could not be read. It may be damaged or not a SplitMoney file.' });
    }
  };
  const choose = async () => {
    try {
      const text = await pickBackupFile();
      if (text != null) await load(text);
    } catch (e: any) {
      setSt({ k: 'error', msg: e?.message === 'too-large' ? 'File is too large to import (limit 25 MB).' : 'Could not open the file. Try saving it first, then choose it here.' });
    }
  };

  const confirmImport = (plan: ImportPlan, dec: Decisions) => {
    setSt({ k: 'loading', msg: 'Importing safely…' });
    setTimeout(() => {
      const res = act(() => applyImport(plan, dec), 'Import complete');
      setSt(res ? { k: 'done', res } : { k: 'preview', plan, dec });
    }, 30);
  };

  if (st.k === 'loading') return <Screen title="Receive data"><View style={{ height: 300 }}><Loader label={st.msg} /></View></Screen>;

  if (st.k === 'done') return (
    <Screen title="Imported" footer={<Button title={st.res.groups.length === 1 ? 'Open group' : 'Done'} onPress={() => (st.res.groups.length === 1 ? router.replace(`/group/${st.res.groups[0].localId}`) : router.replace('/'))} />}>
      <View style={{ alignItems: 'center', gap: space.lg, paddingVertical: space.xxl }}>
        <Animated.View entering={ZoomIn.springify().damping(12)} style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' }}><Check size={52} color="#fff" strokeWidth={3} /></Animated.View>
        <Text style={[type.title, { color: c.text }]}>All set!</Text>
        <T v="body" color={c.sub} center>
          {st.res.txnsAdded} transaction(s) and {st.res.peopleAdded} new people added{st.res.loansAdded ? `, ${st.res.loansAdded} personal records` : ''}.
          {st.res.duplicatesSkipped ? ` ${st.res.duplicatesSkipped} duplicate(s) skipped.` : ''}{st.res.conflictsSkipped ? ` ${st.res.conflictsSkipped} conflicting record(s) left unchanged.` : ''}
        </T>
      </View>
    </Screen>
  );

  if (st.k === 'password') return (
    <Screen title="Protected file" footer={<Button title="Unlock" onPress={() => load(st.text, pw)} disabled={pw.length < 6} />}>
      <View style={{ alignItems: 'center', paddingVertical: space.xl }}><Lock size={42} color={c.primary} /></View>
      <T center>This file is password protected. Ask the sender for the password.</T>
      <Field label="Password" secureTextEntry value={pw} onChangeText={setPw} error={st.err} autoFocus autoCapitalize="none" onSubmitEditing={() => load(st.text, pw)} />
    </Screen>
  );

  if (st.k === 'error') return (
    <Screen title="Receive data" footer={<Button title="Choose another file" onPress={choose} />}>
      <Card><Row gap={space.md}><AlertTriangle size={26} color={c.red} /><View style={{ flex: 1 }}><Text style={[type.bodyStrong, { color: c.text }]}>Import stopped</Text><T v="body" color={c.sub}>{st.msg}</T></View></Row></Card>
      <T v="caption" color={c.sub}>Nothing was saved. Your existing data is unchanged.</T>
    </Screen>
  );

  if (st.k === 'preview') {
    const { plan, dec } = st;
    const setDec = (d: Decisions) => setSt({ ...st, dec: d });
    const anyGroup = plan.groups.some((g) => dec.groupModes[g.group.id] !== 'skip');
    return (
      <Screen title="Review import" subtitle={`${plan.pkg.scope === 'group' ? 'Group' : 'Full backup'} · from SplitMoney v${plan.pkg.appVersion}`}
        footer={<Row><Button title="Cancel" variant="secondary" onPress={() => goBack()} style={{ flex: 1 }} /><Button title="Import" onPress={() => confirmImport(plan, dec)} disabled={!anyGroup && !plan.loans.newLoans} style={{ flex: 1.4 }} /></Row>}>
        {plan.previousImport && (
          <Card style={{ backgroundColor: c.orangeSoft }}><Row gap={space.sm}><AlertTriangle size={18} color={c.orange} /><T v="caption" style={{ flex: 1 }}>You already imported this exact file on {fmtDate(plan.previousImport.at.slice(0, 10))}. Duplicates will be skipped automatically.</T></Row></Card>
        )}
        {plan.groups.map((g, i) => {
          const mode = dec.groupModes[g.group.id];
          const m = (v: number) => formatMoney(v, g.group.currency);
          return (
            <Animated.View key={g.group.id} entering={FadeInDown.delay(i * 60)}>
              <Card>
                <Row gap={space.md}>
                  <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: g.group.color + '22', alignItems: 'center', justifyContent: 'center' }}><GroupIcon name={g.group.icon} color={g.group.color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.heading, { color: c.text }]} numberOfLines={1}>{g.group.name}</Text>
                    <Text style={[type.caption, { color: c.sub }]}>{g.members.length} members · {g.txnCount} transactions{g.dateRange ? ` · ${fmtDate(g.dateRange[0])} – ${fmtDate(g.dateRange[1])}` : ''}</Text>
                  </View>
                </Row>
                <Row gap={space.lg} style={{ marginTop: space.md }}>
                  <View style={{ flex: 1 }}><T v="caption" color={c.sub}>Total expenses</T><T v="amount">{m(g.totalExpenses)}</T></View>
                  <View style={{ flex: 1 }}><T v="caption" color={c.sub}>Settlements</T><T v="amount" color={c.blue}>{m(g.totalSettlements)}</T></View>
                </Row>
                {g.balances.length > 0 && (
                  <View style={{ marginTop: space.md, gap: 4 }}>
                    <T v="micro" color={c.sub}>Outstanding balances</T>
                    {g.balances.map((b) => <Row key={b.personId}><T v="caption" style={{ flex: 1 }}>{b.name}</T><T v="caption" color={b.balance > 0 ? c.green : c.red}>{formatMoney(b.balance, g.group.currency, { sign: true })}</T></Row>)}
                  </View>
                )}
                <Divider />
                {g.existing ? (
                  <View style={{ gap: space.sm, marginTop: space.md }}>
                    <Row gap={6}><AlertTriangle size={16} color={c.orange} /><T v="bodyStrong" color={c.orange} style={{ flex: 1 }}>Already on this phone as “{g.existing.name}”</T></Row>
                    <T v="caption" color={c.sub}>If merged: {g.merge.newTxns} new · {g.merge.duplicates} duplicates skipped{g.merge.conflicts ? ` · ${g.merge.conflicts} conflicts kept as-is` : ''}</T>
                    <Row style={{ flexWrap: 'wrap' }}>
                      {(['merge', 'copy', 'skip'] as GroupMode[]).map((md) => <Chip key={md} label={{ merge: 'Merge new records', copy: 'Import as separate copy', skip: "Don't import", new: '' }[md]} selected={mode === md} onPress={() => setDec({ ...dec, groupModes: { ...dec.groupModes, [g.group.id]: md } })} />)}
                    </Row>
                    {mode === 'copy' && <T v="caption" color={c.orange}>A copy has its own balances. The same expenses would be counted in both groups.</T>}
                  </View>
                ) : (
                  <View style={{ gap: space.sm, marginTop: space.md }}>
                    <T v="caption" color={c.green}>New group — {g.txnCount} records will be added.{g.sameNameGroups.length ? ' You have a different group with the same name; it will not be touched.' : ''}</T>
                    {plan.groups.length > 1 && <Row><Chip label="Import" selected={mode !== 'skip'} onPress={() => setDec({ ...dec, groupModes: { ...dec.groupModes, [g.group.id]: 'new' } })} /><Chip label="Skip" selected={mode === 'skip'} onPress={() => setDec({ ...dec, groupModes: { ...dec.groupModes, [g.group.id]: 'skip' } })} /></Row>}
                  </View>
                )}
              </Card>
            </Animated.View>
          );
        })}

        {plan.loans.incoming > 0 && (
          <Card><T v="bodyStrong">Personal ledger</T><T v="caption" color={c.sub}>{plan.loans.newLoans} new records · {plan.loans.duplicates} already present · {plan.loans.newPayments} new repayments</T></Card>
        )}

        <Section title="Who's who">
          <T v="caption" color={c.sub}>People are only matched when you say so. Link someone to an existing person (or to you) to combine their balances.</T>
          {plan.people.filter((pp) => plan.groups.some((g) => dec.groupModes[g.group.id] !== 'skip' && g.members.some((mm) => mm.id === pp.person.id)) || plan.pkg.payload.loans.some((l) => l.person_id === pp.person.id)).map((pp) => {
            const link = dec.personLinks[pp.person.id];
            const setLink = (v: string | null) => setDec({ ...dec, personLinks: { ...dec.personLinks, [pp.person.id]: v } });
            const opts = [...(pp.existingSameId ? [pp.existingSameId] : []), ...pp.nameMatches];
            return (
              <Card key={pp.person.id}>
                <Row gap={space.md}>
                  <Avatar name={pp.person.name} size={38} />
                  <View style={{ flex: 1 }}><T v="bodyStrong">{pp.person.name}</T>{pp.person.is_self ? <T v="caption" color={c.sub}>The sender</T> : null}</View>
                </Row>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: space.md }}>
                  <Chip label="New person" selected={!link} onPress={() => setLink(null)} />
                  {self && <Chip label={`This is me (${self.name})`} selected={link === self.id} onPress={() => setLink(self.id)} />}
                  {opts.filter((o) => o.id !== self?.id).map((o) => <Chip key={o.id} label={`Same as ${o.name}`} selected={link === o.id} onPress={() => setLink(o.id)} />)}
                </ScrollView>
              </Card>
            );
          })}
        </Section>
        <T v="caption" color={c.sub}>Imports are all-or-nothing: if anything fails, nothing is saved.</T>
      </Screen>
    );
  }

  return (
    <Screen title="Receive data">
      <Empty art="wallet" title="Receive a group or backup" body="Import data someone shared with you. You'll see a full preview before anything is saved." />
      <Button title="Choose received file" icon={<FolderOpen size={18} color="#fff" />} onPress={choose} />
      <Section title="Receiving over Bluetooth">
        <Card>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <Bluetooth size={22} color={c.primary} />
            <View style={{ flex: 1, gap: 6 }}>
              {isAndroid ? (
                <>
                  <T v="body">1. Turn on Bluetooth and accept the incoming file when your phone asks.</T>
                  <T v="body">2. It is saved to Downloads (or the “Bluetooth” folder).</T>
                  <T v="body">3. Tap “Choose received file” above and pick it.</T>
                  <T v="caption" color={c.sub}>Quick Share / Nearby Share works the same way.</T>
                </>
              ) : (
                <>
                  <T v="body">1. Keep AirDrop on (Contacts Only or Everyone for 10 minutes).</T>
                  <T v="body">2. Accept the file and save it to Files.</T>
                  <T v="body">3. Tap “Choose received file” above and pick it.</T>
                  <T v="caption" color={c.sub}>iPhones can’t receive classic Bluetooth files from Android. Use AirDrop between Apple devices; with Android, share the “SplitMoney file” over a USB cable, or any messaging app when online.</T>
                </>
              )}
            </View>
          </Row>
        </Card>
      </Section>
    </Screen>
  );
}
