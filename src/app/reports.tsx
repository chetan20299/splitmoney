import React, { useState } from 'react';
import { View } from 'react-native';
import { FileText, Users, User, ArrowUpRight, ArrowDownLeft, CalendarDays, BookOpen } from '../ui/icons';
import { useTheme, space } from '../ui/theme';
import { Screen, ListRow, Divider, PickerSheet, showError, Loader, Avatar, GroupIcon, T } from '../ui/kit';
import { ListCard } from '../ui/rows';
import * as R from '../db/repo';
import { useSettings, monthLabel } from '../state/settings';
import { groupReportBlocks, personReportBlocks, loansReportBlocks, monthlyReportBlocks, fullStatementBlocks } from '../services/pdf';
import { openPdf as exportPdf } from '../ui/pdfSheet';

export default function Reports() {
  const c = useTheme();
  const cur = useSettings((s) => s.currency);
  const [pick, setPick] = useState<'group' | 'person' | 'month' | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Parameters<typeof exportPdf>[0], meta: { scope: string; groupId: string | null }) => {
    setBusy(true);
    try { await exportPdf(fn(), meta); } catch (e) { showError(e); } finally { setBusy(false); }
  };
  const months = R.activeMonths().map((ym) => ({ ym }));
  const ic = (I: any) => <I size={18} color={c.text} />;
  if (busy) return <Screen title="PDF reports"><View style={{ height: 300 }}><Loader label="Building your PDF…" /></View></Screen>;
  return (
    <Screen title="PDF reports" subtitle="A4, generated offline">
      <T v="caption" color={c.sub}>Each report opens a preview right away and creates an A4 PDF on this device. Then share it (WhatsApp, Mail, Files…) or download it.</T>
      <ListCard>
        <ListRow icon={ic(Users)} title="Group report" sub="Members, contributions, balances, settlements, all transactions" onPress={() => setPick('group')} />
        <Divider />
        <ListRow icon={ic(User)} title="Person statement" sub="Everything involving one person" onPress={() => setPick('person')} />
        <Divider />
        <ListRow icon={ic(ArrowUpRight)} title="Personal lending" onPress={() => run(() => loansReportBlocks('out', cur), { scope: 'lending', groupId: null })} />
        <Divider />
        <ListRow icon={ic(ArrowDownLeft)} title="Personal borrowing" onPress={() => run(() => loansReportBlocks('in', cur), { scope: 'borrowing', groupId: null })} />
        <Divider />
        <ListRow icon={ic(CalendarDays)} title="Monthly transactions" sub={months.length ? undefined : 'No data yet'} onPress={months.length ? () => setPick('month') : undefined} />
        <Divider />
        <ListRow icon={ic(BookOpen)} title="Complete financial statement" onPress={() => run(() => fullStatementBlocks(cur), { scope: 'full', groupId: null })} />
      </ListCard>
      <T v="caption" color={c.sub}><FileText size={12} color={c.sub} /> Green = to receive, red = payable, blue = settled, orange = pending.</T>
      <PickerSheet visible={pick === 'group'} onClose={() => setPick(null)} title="Choose group"
        options={R.listGroups(false).concat(R.listGroups(true)).map((g) => ({ value: g.id, label: g.name, sub: `${g.members} members`, icon: <GroupIcon name={g.icon} color={g.color} size={18} /> }))}
        onPick={(id) => run(() => groupReportBlocks(id), { scope: 'group', groupId: id })} />
      <PickerSheet visible={pick === 'person'} onClose={() => setPick(null)} title="Choose person"
        options={R.listPeople().map((p) => ({ value: p.id, label: p.is_self ? `${p.name} (You)` : p.name, icon: <Avatar name={p.name} size={32} /> }))}
        onPick={(id) => run(() => personReportBlocks(id, cur), { scope: 'person', groupId: null })} />
      <PickerSheet visible={pick === 'month'} onClose={() => setPick(null)} title="Choose month"
        options={months.map((m) => ({ value: m.ym, label: monthLabel(m.ym) }))}
        onPick={(ym) => run(() => monthlyReportBlocks(ym, cur), { scope: 'monthly', groupId: null })} />
      <View style={{ height: space.lg }} />
    </Screen>
  );
}
