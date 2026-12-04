import React, { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Bluetooth, FileJson, Sheet as SheetIcon, FileText, ShieldCheck, WifiOff } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, Row, Segmented, Chip, Toggle, Field, Section, GroupIcon, showError, useToast, Loader, T } from '../ui/kit';
import * as R from '../db/repo';
import { useSettings } from '../state/settings';
import { runShare, Format } from '../services/share';
import { tap } from '../ui/kit';
import { isIOS } from '../services/files';

const METHODS: { f: Format; icon: any; title: string; sub: string }[] = [
  { f: 'bluetooth', icon: Bluetooth, title: isIOS ? 'Nearby device (AirDrop)' : 'Bluetooth / Nearby Share',
    sub: isIOS ? 'Send directly to a nearby iPhone or iPad — no internet needed' : 'Pick “Bluetooth” or “Quick Share” in the next screen — no internet needed' },
  { f: 'json', icon: FileJson, title: 'SplitMoney file', sub: 'Download or send via any app. Import it with “Restore & import”' },
  { f: 'csv', icon: SheetIcon, title: 'Spreadsheet (CSV)', sub: 'For Excel / Sheets. Cannot be imported back' },
  { f: 'pdf', icon: FileText, title: 'PDF report', sub: 'Printable statement — choose “Save as PDF” on the print screen' },
];

export default function ShareScreen() {
  const c = useTheme();
  const p = useLocalSearchParams<{ groupId?: string }>();
  const cur = useSettings((s) => s.currency);
  const groups = R.listGroups(false).concat(R.listGroups(true));
  const [scope, setScope] = useState<'group' | 'full'>(p.groupId ? 'group' : 'full');
  const [groupId, setGroupId] = useState(p.groupId ?? groups[0]?.id);
  const [contact, setContact] = useState(false);
  const [protect, setProtect] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState<Format | null>(null);
  const g = groups.find((x) => x.id === groupId);

  const go = async (f: Format) => {
    if (scope === 'group' && !groupId) return;
    const usesPw = protect && (f === 'json' || f === 'bluetooth');
    if (usesPw && pw.length < 6) return showError(new R.UserError('Password must be at least 6 characters'));
    tap();
    setBusy(f);
    try {
      await runShare({ scope, groupId, format: f, includeContactInfo: contact, password: usesPw ? pw : undefined, currency: cur });
      useToast.getState().show('Export ready');
    } catch (e) { showError(e); } finally { setBusy(null); }
  };

  return (
    <Screen title="Share data" subtitle={scope === 'group' ? g?.name : 'Complete backup'}>
      {!p.groupId && <Segmented value={scope} onChange={setScope} options={[{ value: 'full', label: 'Full backup' }, { value: 'group', label: 'One group' }]} />}
      {scope === 'group' && !p.groupId && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {groups.map((x) => <Chip key={x.id} label={x.name} color={x.color} selected={groupId === x.id} icon={<GroupIcon name={x.icon} color={groupId === x.id ? '#fff' : x.color} size={14} />} onPress={() => setGroupId(x.id)} />)}
        </ScrollView>
      )}
      {scope === 'group' && g && (
        <Card><T v="caption" color={c.sub}>Only “{g.name}” — its {g.members} members and their transactions in this group — will be shared. Other groups and your personal ledger stay private.</T></Card>
      )}

      <Section title="Send as">
        {METHODS.map((m, i) => (
          <Card key={m.f} onPress={busy ? undefined : () => go(m.f)} delay={i * 50}>
            <Row gap={space.md}>
              <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}><m.icon size={22} color={c.dark ? '#BFDBFE' : c.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[type.bodyStrong, { color: c.text }]}>{busy === m.f ? 'Preparing…' : m.title}</Text>
                <Text style={[type.caption, { color: c.sub }]}>{m.sub}</Text>
              </View>
            </Row>
          </Card>
        ))}
      </Section>

      <Section title="Privacy">
        <Card>
          <Toggle label="Include phone numbers & notes" sub="Off by default. Names are always included." value={contact} onChange={setContact} />
          <Toggle label="Password-protect file" sub="AES-256 encryption. The receiver needs this password." value={protect} onChange={setProtect} />
          {protect && <Field label="Password" secureTextEntry value={pw} onChangeText={setPw} placeholder="At least 6 characters" autoCapitalize="none" />}
        </Card>
      </Section>
      <Row gap={space.sm}><WifiOff size={16} color={c.sub} /><T v="caption" color={c.sub} style={{ flex: 1 }}>Everything is prepared on this phone. SplitMoney never uploads your data.</T></Row>
      <Row gap={space.sm}><ShieldCheck size={16} color={c.sub} /><T v="caption" color={c.sub} style={{ flex: 1 }}>Files carry an integrity checksum. The receiver previews and confirms before anything is saved.</T></Row>
      {busy && <Animated.View entering={FadeIn} style={{ height: 120 }}><Loader label="Preparing your file…" /></Animated.View>}
    </Screen>
  );
}
