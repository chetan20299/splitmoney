import React, { useState } from 'react';
import { View, Text, Linking } from 'react-native';
import { router } from 'expo-router';
import { enableLock } from '../../services/lock';
import { Coins, CalendarDays, Languages, Share2, Download, FileText, HardDrive, Contact, Bluetooth, ShieldCheck, Info, Wallet, CircleHelp, Mail, MessageCircle, User, ArrowLeftRight } from '../../ui/icons';
import { useTheme, type, space } from '../../ui/theme';
import { Screen, Section, Segmented, ListRow, Divider, PickerSheet, Toggle, Sheet, Button, Logo, Row, T, showError, InfoButton, Field, useToast } from '../../ui/kit';
import { ListCard } from '../../ui/rows';
import { useSettings, DateFmt, fmtDate } from '../../state/settings';
import { currencySymbol, currencyName } from '../../core/money';
import { CurrencyPicker, fmtRate } from '../../ui/currency';
import { listLocks, lockRate } from '../../services/rates';
import { BRAND, feedbackUrl } from '../../config/brand';

export default function SettingsScreen() {
  const c = useTheme();
  const s = useSettings();
  const [pick, setPick] = useState<'currency' | 'date' | null>(null);
  const [bt, setBt] = useState(false);
  const [pay, setPay] = useState(false);
  const [fx, setFx] = useState(false);
  const [upi, setUpi] = useState(s.payUpi);
  const [phone, setPhone] = useState(s.payPhone);
  const upiErr = upi.trim() && !/^[\w.-]{2,256}@[A-Za-z][\w.-]{1,63}$/.test(upi.trim()) ? 'Looks like name@bank, e.g. ravi@okicici' : null;
  const phoneErr = phone.trim() && !/^\+?[\d\s-]{6,20}$/.test(phone.trim()) ? 'Enter a valid mobile number' : null;
  const savePay = () => { s.set('payUpi', upi.trim()); s.set('payPhone', phone.trim()); setPay(false); useToast.getState().show('Payment details saved'); };
  const mail = (url: string) => Linking.openURL(url).catch(() => showError(new Error('No email app found. Write to ' + BRAND.email)));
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
          <ListRow icon={ic(Coins)} title="Currency" sub={`${currencySymbol(s.currency).trim()} ${s.currency} · ${currencyName(s.currency)} · default for new groups, Personal & Spends`} onPress={() => setPick('currency')} />
          <Divider />
          <ListRow icon={ic(ArrowLeftRight)} title="Exchange rates" sub={`${listLocks().length || 'No'} locked rate${listLocks().length === 1 ? '' : 's'} · others update daily`} onPress={() => setFx(true)} />
          <Divider />
          <ListRow icon={ic(CalendarDays)} title="Date format" sub={fmtDate('2026-12-03', s.dateFormat)} onPress={() => setPick('date')} />
          <Divider />
          <ListRow icon={ic(Languages)} title="Language" sub="English (more languages planned)" chevron={false} />
        </ListCard>
      </Section>

      <Section title="Splitting">
        <ListCard>
          <Row style={{ paddingVertical: 6 }}>
            <View style={{ flex: 1 }}><Toggle label="Round figures for new groups" sub={`${s.roundUp ? 'On: ₹50.10 → ₹51' : 'Off: exact amounts'}. Each group can change it in Edit group.`} value={s.roundUp} onChange={(v) => s.set('roundUp', v)} /></View>
            <InfoButton topic="round" />
          </Row>
        </ListCard>
      </Section>

      <Section title="Receive payments">
        <ListCard>
          <ListRow icon={ic(Wallet)} title="Your UPI & payment number" sub={s.payUpi || s.payPhone ? [s.payUpi && `UPI ${s.payUpi}`, s.payPhone && `GPay/PhonePe ${s.payPhone}`].filter(Boolean).join(' · ') : 'Add them so others can pay you — shown in reminders and PDFs'}
            onPress={() => { setUpi(s.payUpi); setPhone(s.payPhone); setPay(true); }} />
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

      <Section title="Help">
        <ListCard>
          <ListRow icon={ic(CircleHelp)} title="How to use" sub="Every feature explained, with examples" onPress={() => router.push('/help')} />
        </ListCard>
      </Section>

      <Section title="Developer & feedback">
        <ListCard>
          <ListRow icon={ic(User)} title={BRAND.createdBy} sub="Designer & developer" chevron={false} />
          <Divider />
          <ListRow icon={ic(Mail)} title="Email" sub={BRAND.email} onPress={() => mail(`mailto:${BRAND.email}`)} />
          <Divider />
          <ListRow icon={ic(MessageCircle)} title="Share feedback" sub="Ideas, problems or praise — opens your email app" onPress={() => mail(feedbackUrl())} />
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

      <CurrencyPicker visible={pick === 'currency'} onClose={() => setPick(null)} title="Default currency" value={s.currency} onPick={(v) => s.set('currency', v)} />
      <Sheet visible={fx} onClose={() => setFx(false)} title="Exchange rates">
        <Row style={{ alignItems: 'flex-start' }}><InfoButton topic="currency" /><T v="caption" color={c.sub} style={{ flex: 1 }}>Rates are downloaded once a day (free, no account) and saved on this device, so conversion works offline. A locked rate is always used instead. Lock or change a rate from any amount entered in another currency.</T></Row>
        {listLocks().length === 0 ? <T v="caption" color={c.sub} center>No locked rates.</T> : listLocks().map((l) => (
          <Row key={l.from + l.to}>
            <T style={{ flex: 1 }}>1 {l.from} = {currencySymbol(l.to).trim()}{fmtRate(l.rate)} <T v="caption" color={c.sub}>({l.to})</T></T>
            <Button small variant="secondary" title="Unlock" onPress={() => { lockRate(l.from, l.to, null); s.bump(); }} />
          </Row>
        ))}
      </Sheet>
      <PickerSheet visible={pick === 'date'} onClose={() => setPick(null)} title="Date format"
        options={(['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as DateFmt[]).map((f) => ({ value: f, label: fmtDate('2026-12-03', f), sub: f }))} onPick={(v) => s.set('dateFormat', v as DateFmt)} />
      <Sheet visible={pay} onClose={() => setPay(false)} title="Receive payments"
        footer={<Button title="Save" onPress={savePay} disabled={!!upiErr || !!phoneErr} />}>
        <T v="caption" color={c.sub}>Shown in payment reminders and at the top of your PDF reports, so whoever owes you can copy them and pay. Stored only on this device.</T>
        <Field label="UPI ID" placeholder="e.g. yourname@okhdfcbank" value={upi} onChangeText={setUpi} autoCapitalize="none" autoCorrect={false} maxLength={80} error={upiErr} />
        <Field label="GPay / PhonePe / Paytm number" placeholder="e.g. 98xxxxxx10" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} error={phoneErr} />
        <Row style={{ alignItems: 'flex-start' }}><InfoButton topic="pay" /><T v="caption" color={c.sub} style={{ flex: 1 }}>Leave a field empty to hide it.</T></Row>
      </Sheet>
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
