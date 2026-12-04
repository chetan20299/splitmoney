import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { router } from 'expo-router';
import { Database, Image as ImageIcon, Trash2, Upload, Download, HardDrive, ShieldCheck } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Card, ListRow, Divider, act, confirm, Section, T } from '../ui/kit';
import { ListCard } from '../ui/rows';
import { storageReport, fmtBytes, clearCache } from '../services/files';
import { count } from '../db/store';
import { useSettings } from '../state/settings';

type Report = Awaited<ReturnType<typeof storageReport>>;

export default function Storage() {
  const c = useTheme();
  const rev = useSettings((s) => s.rev);
  const [r, setR] = useState<Report | null>(null);
  useEffect(() => { storageReport().then(setR).catch(() => {}); }, [rev]);
  const ic = (I: any, col = c.text) => <I size={18} color={col} />;

  return (
    <Screen title="Storage">
      <Card>
        <T v="caption" color={c.sub}>Your records (compact, on this device)</T>
        <Text style={[type.display, { color: c.text }]}>{r ? fmtBytes(r.database) : '…'}</Text>
        <T v="caption" color={c.sub}>{count('transactions').toLocaleString()} transactions · {count('groups')} groups · {count('people')} people</T>
      </Card>
      {r && (
        <ListCard>
          <ListRow icon={ic(Database)} title="Database" sub="All your financial records (IndexedDB)" right={<T v="bodyStrong">{fmtBytes(r.database)}</T>} chevron={false} />
          <Divider />
          <ListRow icon={ic(ImageIcon)} title="Photos & receipts" sub={`${r.attachments.files} images, stored with your records`} right={<T v="bodyStrong">{fmtBytes(r.attachments.bytes)}</T>} chevron={false} />
          <Divider />
          <ListRow icon={ic(HardDrive)} title="Offline app files" sub="Lets SplitMoney open without internet" right={<T v="bodyStrong">{r.cache != null ? fmtBytes(r.cache) : '—'}</T>} chevron={false} />
          <Divider />
          <ListRow icon={ic(ShieldCheck)} title="Protected from clean-up" sub={r.persisted ? 'Yes — the browser will not remove your data to free space' : 'Not yet — add SplitMoney to your home screen to protect it'} chevron={false}
            right={r.usage != null && r.quota ? <T v="caption" color={c.sub}>{fmtBytes(r.usage)} of {fmtBytes(r.quota)}</T> : undefined} />
        </ListCard>
      )}
      <Section title="Clean up">
        <ListCard>
          <ListRow icon={ic(Trash2)} title="Clear offline app files" sub="Re-downloaded next time you are online — never your records"
            onPress={() => confirm('Clear offline files?', 'Your groups, transactions and photos are not affected. The app needs internet once to download its files again.', 'Clear', () => clearCache().then(() => act(() => {}, 'Offline files cleared')), false)} />
        </ListCard>
      </Section>
      <Section title="Database">
        <ListCard>
          <ListRow icon={ic(Upload)} title="Back up database" sub="Full, validated backup file (optionally encrypted)" onPress={() => router.push('/share')} />
          <Divider />
          <ListRow icon={ic(Download)} title="Restore from backup" sub="Preview first; duplicates are skipped" onPress={() => router.push('/receive')} />
        </ListCard>
      </Section>
      <View style={{ height: space.md }} />
    </Screen>
  );
}
