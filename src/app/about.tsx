import React from 'react';
import { View, Text, Linking } from 'react-native';
import { Mail, MessageCircle, WifiOff, ShieldCheck, HardDrive, Heart } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, Logo, Row, Button, Section, T, showError, Hero } from '../ui/kit';
import { BRAND, feedbackUrl } from '../config/brand';

function Item({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  const c = useTheme();
  return (
    <Row gap={space.md} style={{ alignItems: 'flex-start', paddingVertical: 8 }}>
      <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1 }}><T v="bodyStrong">{title}</T><T v="caption" color={c.sub}>{body}</T></View>
    </Row>
  );
}

export default function About() {
  const c = useTheme();
  const mail = (url: string) => Linking.openURL(url).catch(() => showError(new Error('No email app found. Write to ' + BRAND.email)));
  const ic = c.dark ? '#BFDBFE' : c.primary;
  return (
    <Screen title={`About ${BRAND.name}`}>
      <Hero>
        <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.md }}>
          <Logo size={76} animate="intro" />
          <Text style={[type.title, { color: '#fff' }]}>{BRAND.name}</Text>
          <Text style={[type.body, { color: 'rgba(255,255,255,0.85)', textAlign: 'center' }]}>{BRAND.tagline}</Text>
          <Text style={[type.caption, { color: 'rgba(255,255,255,0.7)' }]}>Version {BRAND.version}</Text>
        </View>
      </Hero>
      <Card>
        <T v="micro" color={c.sub}>What is {BRAND.name}?</T>
        <T style={{ marginTop: 6 }}>{BRAND.description}</T>
      </Card>
      <Card>
        <T v="micro" color={c.sub}>Created by</T>
        <Text style={[type.heading, { color: c.text, marginTop: 4 }]}>{BRAND.createdBy}</Text>
        <Row style={{ marginTop: space.sm }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Contact: {BRAND.email}</T></Row>
        <Row style={{ marginTop: space.md }}>
          <Button title="Email" variant="secondary" small icon={<Mail size={16} color={ic} />} onPress={() => mail(`mailto:${BRAND.email}`)} style={{ flex: 1 }} />
          <Button title="Share feedback" variant="secondary" small icon={<MessageCircle size={16} color={ic} />} onPress={() => mail(feedbackUrl())} style={{ flex: 1.3 }} />
        </Row>
      </Card>
      <Section title="Privacy & your data">
        <Card>
          <Item icon={<WifiOff size={18} color={ic} />} title="Works fully offline" body="No account, no cloud. After the first visit the app works without internet. Every feature — splitting, reports, backups and sharing — runs on your device." />
          <Item icon={<ShieldCheck size={18} color={ic} />} title="Private by design" body="SplitMoney has no servers, analytics or ads. Nothing is uploaded. Shared files go only where you send them. The only download is daily exchange rates, which sends nothing but a currency code." />
          <Item icon={<HardDrive size={18} color={ic} />} title="You own your data" body="Records live in this browser's private storage (IndexedDB) on this device. Export a full backup any time; clearing site data or removing the app deletes local data." />
        </Card>
      </Section>
      <Section title="Credits">
        <Card>
          <T v="caption" color={c.sub}>A web app (PWA) built with React, TypeScript, Zustand, Zod, jsPDF, PDF.js, Lucide icons and the audited @noble cryptography libraries.</T>
          <Row style={{ marginTop: space.md }} gap={6}><Heart size={14} color={c.red} /><T v="caption" color={c.sub}>Designed and developed by {BRAND.createdBy}.</T></Row>
        </Card>
      </Section>
    </Screen>
  );
}
