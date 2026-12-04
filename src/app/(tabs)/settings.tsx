import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { router } from 'expo-router';
import { enableLock } from '../../services/lock';
import { Coins, CalendarDays, Languages, Share2, Download, FileText, HardDrive, Contact, Bluetooth, ShieldCheck, Info } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Section, Segmented, ListRow, Divider, PickerSheet, Toggle, Sheet, Button, Logo, Row, T, showError } from '../../ui/kit';
import { ListCard } from '../../ui/rows';
import { useSettings, DateFmt, fmtDate } from '../../state/settings';
import { CURRENCIES } from '../../core/money';
import { BRAND } from '../../config/brand';

export default function SettingsScreen() {
  const c = useTheme();
  const s = useSettings();
  const [pick, setPick] = useState<'currency' | 'date' | null>(null);
  const [bt, setBt] = useState(false);
  const ic = (I: any) => <I size={18} color={c.text} />;

  const toggleLock = async (on: boolean) => {
    try {
      if (on && !(await enableLock())) return;
      s.set('appLock', on);
    } catch (e) { showError(e); }
  };

  return (
    <Screen title="Settings" back={false} large>
      <Section title="Appearance">
        <Segmented value={s.theme} onChange={(v) => s.set('theme', v)} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <ListCard>
          <ListRow icon={ic(Coins)} title="Currency" sub={`${CURRENCIES[s.currency]?.symbol.trim()} ${s.currency} · default for new groups & personal ledger`} onPress={() => setPick('currency')} />
          <Divider />
          <ListRow icon={ic(CalendarDays)} title="Date format" sub={fmtDate('2026-12-03', s.dateFormat)} onPress={() => setPick('date')} />
          <Divider />
          <ListRow icon={ic(Languages)} title="Language" sub="English (more languages planned)" chevron={false} />
        </ListCard>
      </Section>

      <Section title="Security">
        <ListCard><View style={{ paddingVertical: 6 }}><Toggle label="App lock" sub="Require fingerprint / face / device PIN to open" value={s.appLock} onChange={toggleLock} /></View></ListCard>
      </Section>

      <Section title="Data">
        <ListCard>
          <ListRow icon={ic(Share2)} title="Backup & share" sub="Full backup or a single group — file, Bluetooth, CSV, PDF" onPress={() => router.push('/share')} />
          <Divider />
          <ListRow icon={ic(Download)} title="Restore & import" sub="Open a SplitMoney file with preview" onPress={() => router.push('/receive')} />
          <Divider />
          <ListRow icon={ic(FileText)} title="PDF reports" sub="Group, person, monthly, lending, full statement" onPress={() => router.push('/reports')} />
          <Divider />
          <ListRow icon={ic(HardDrive)} title="Storage" sub="Database size, cache and temporary files" onPress={() => router.push('/storage')} />
          <Divider />
          <ListRow icon={ic(Contact)} title="People" onPress={() => router.push('/people')} />
          <Divider />
          <ListRow icon={ic(Bluetooth)} title="Bluetooth & nearby sharing" sub="How offline transfer works" onPress={() => setBt(true)} />
        </ListCard>
      </Section>

      <Section title="About">
        <ListCard>
          <ListRow icon={ic(ShieldCheck)} title="Privacy" sub="Your data stays on this device" onPress={() => router.push('/about')} />
          <Divider />
          <ListRow icon={ic(Info)} title={`About ${BRAND.name}`} sub={`Version ${BRAND.version}`} onPress={() => router.push('/about')} />
        </ListCard>
      </Section>

      <Row style={{ justifyContent: 'center', paddingTop: space.md }} gap={8}>
        <Logo size={20} /><Text style={[type.caption, { color: c.faint }]}>{BRAND.name} · Created by {BRAND.createdBy}</Text>
      </Row>

      <PickerSheet visible={pick === 'currency'} onClose={() => setPick(null)} title="Currency"
        options={Object.keys(CURRENCIES).map((k) => ({ value: k, label: `${CURRENCIES[k].symbol.trim()}  ${k}`, sub: k === s.currency ? 'Selected' : undefined }))} onPick={(v) => s.set('currency', v)} />
      <PickerSheet visible={pick === 'date'} onClose={() => setPick(null)} title="Date format"
        options={(['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as DateFmt[]).map((f) => ({ value: f, label: fmtDate('2026-12-03', f), sub: f }))} onPick={(v) => s.set('dateFormat', v as DateFmt)} />
      <Sheet visible={bt} onClose={() => setBt(false)} title="Bluetooth & nearby sharing">
        <T>SplitMoney hands the file to your phone’s built-in share screen, so it goes straight from phone to phone with no server in between:</T>
        <T>• <T v="bodyStrong">Android:</T> Share → choose <T v="bodyStrong">Bluetooth</T> or <T v="bodyStrong">Quick Share</T>. The receiver accepts the file, then imports it in SplitMoney.</T>
        <T>• <T v="bodyStrong">iPhone / iPad:</T> Share → <T v="bodyStrong">AirDrop</T> (uses Bluetooth + peer-to-peer Wi-Fi, still offline).</T>
        <T v="caption" color={c.sub}>Android and iPhone cannot exchange classic Bluetooth files with each other — that’s a platform limit. Between them, use a USB cable or any messaging app.</T>
        <T v="caption" color={c.sub}>SplitMoney itself requests no Bluetooth or location permission; the system share screen handles pairing and security. If Bluetooth is off, turn it on in your phone’s settings. On a computer, the file is downloaded instead.</T>
      </Sheet>
    </Screen>
  );
}
