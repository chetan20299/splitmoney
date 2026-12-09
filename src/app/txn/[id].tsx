import React from 'react';
import { View, Text, Image, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Pencil, Ban, RotateCcw, Trash2, Paperclip, X } from '../../ui/icons';
import { useTheme, type, space, radius } from '../../ui/theme';
import { Screen, Card, Avatar, Row, Badge, Button, act, confirm, Empty, Divider, TxnIcon, showError, T, goBack } from '../../ui/kit';
import { ListCard } from '../../ui/rows';
import { useData } from '../../state/useData';
import * as R from '../../db/repo';
import { formatMoney } from '../../core/money';
import { fmtDate, fmtDateTime } from '../../state/settings';
import { pickImage } from '../../services/files';

const KIND: Record<string, string> = { expense: 'Expense', settlement: 'Settlement', refund: 'Refund', adjustment: 'Adjustment' };

export default function TxnDetail() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useData(() => {
    const t = R.getTxn(id);
    if (!t) return null;
    const people = new Map(R.groupMembers(t.group_id).map((p) => [p.id, p]));
    const atts = R.attachmentsOf('transaction', id);
    return { t, g: R.getGroup(t.group_id)!, shares: R.getShares(id), people, self: R.getSelf()?.id, atts };
  }, [id]);
  if (data === null) return <Screen title="Transaction"><Empty title="Not found" body="This transaction was deleted." art="list" /></Screen>;
  if (!data) return <Screen title="Transaction"><View /></Screen>;
  const { t, g, shares, people, self, atts } = data;
  const m = (v: number) => formatMoney(v, g.currency);
  const nm = (pid: string) => (pid === self ? 'You' : people.get(pid)?.name ?? 'Former member');
  const sign = t.kind === 'refund' ? -1 : 1;
  const mine = self ? (shares.find((s) => s.personId === self)?.paid ?? 0) - (shares.find((s) => s.personId === self)?.owed ?? 0) : 0;

  const edit = () => router.push(t.kind === 'settlement' ? { pathname: '/settle', params: { id, groupId: t.group_id } } : { pathname: '/expense', params: { id } });
  const attach = async () => {
    try {
      const uri = await pickImage(1280);
      if (uri) act(() => R.addAttachment('transaction', id, uri), 'Receipt attached');
    } catch (e) { showError(e); }
  };

  return (
    <Screen title={KIND[t.kind]} subtitle={g.name}
      footer={
        <Row>
          {t.status === 'active' && <Button title="Edit" variant="secondary" icon={<Pencil size={16} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={edit} style={{ flex: 1 }} />}
          <Button title={t.status === 'active' ? 'Cancel' : 'Restore'} variant="secondary" style={{ flex: 1 }}
            icon={t.status === 'active' ? <Ban size={16} color={c.dark ? '#BFDBFE' : c.primary} /> : <RotateCcw size={16} color={c.dark ? '#BFDBFE' : c.primary} />}
            onPress={() => t.status === 'active'
              ? confirm('Cancel this transaction?', 'It stays in history but no longer affects balances. You can restore it later.', 'Cancel transaction', () => act(() => R.setTxnStatus(id, 'cancelled'), 'Transaction cancelled'))
              : act(() => R.setTxnStatus(id, 'active'), 'Transaction restored')} />
          <Button title="" variant="danger" icon={<Trash2 size={18} color={c.red} />} style={{ width: 56 }}
            onPress={() => confirm('Delete permanently?', 'Balances will be recalculated. This cannot be undone (a record is kept in the audit log).', 'Delete', () => { if (act(() => (R.deleteTxn(id), true), 'Transaction deleted')) goBack(); })} />
        </Row>
      }>
      <Card>
        <Row gap={space.md}>
          <TxnIcon type={t.kind} status={t.status} myNet={mine} color={g.color} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.heading, { color: c.text }]} numberOfLines={2}>{t.description}</Text>
            <Text style={[type.caption, { color: c.sub }]}>{fmtDate(t.date)}{t.payment_method ? ` · ${t.payment_method}` : ''}</Text>
          </View>
          {t.status === 'cancelled' ? <Badge status="cancelled" /> : t.kind === 'settlement' ? <Badge status="settled" /> : null}
        </Row>
        <Text style={[type.display, { color: t.status === 'cancelled' ? c.faint : t.kind === 'settlement' ? c.blue : c.text, marginTop: space.md }]}>{m(t.amount)}</Text>
        {t.kind !== 'settlement' && mine !== 0 && t.status === 'active' && (
          <Text style={[type.bodyStrong, { color: mine * sign > 0 ? c.green : c.red }]}>{mine * sign > 0 ? `You get back ${m(mine * sign)}` : `Your share: you owe ${m(-mine * sign)}`}</Text>
        )}
      </Card>

      <ListCard>
        {shares.map((s, i) => (
          <View key={s.personId}>
            {i > 0 && <Divider />}
            <Row gap={space.md} style={{ paddingVertical: 12 }}>
              <Avatar name={nm(s.personId)} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[type.bodyStrong, { color: c.text }]} numberOfLines={1}>{nm(s.personId)}</Text>
                <Text style={[type.caption, { color: c.sub }]}>
                  {t.kind === 'settlement' ? (s.paid ? `Paid ${m(s.paid)}` : `Received ${m(s.owed)}`)
                    : [s.paid ? `${t.kind === 'refund' ? 'Received' : 'Paid'} ${m(s.paid)}` : null, s.owed ? `Share ${m(s.owed)}` : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {t.kind !== 'settlement' && <Text style={[type.amount, { color: (s.paid - s.owed) * sign > 0 ? c.green : (s.paid - s.owed) * sign < 0 ? c.red : c.sub }]}>{formatMoney((s.paid - s.owed) * sign, g.currency, { sign: true })}</Text>}
            </Row>
          </View>
        ))}
      </ListCard>

      {!!t.notes && <Card><T v="caption" color={c.sub}>Notes</T><T style={{ marginTop: 4 }}>{t.notes}</T></Card>}

      <Card>
        <Row><T v="caption" color={c.sub} style={{ flex: 1 }}>Split method</T><T v="caption">{t.split_mode}</T></Row>
        {t.kind !== 'settlement' && !!t.category && <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Category</T><T v="caption">{R.categoryName(t.category)}</T></Row>}
        {!!t.fx && <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Paid in</T><T v="caption">{R.fxLabel(t.fx)} = {m(t.amount)}</T></Row>}
        {!!t.fee && <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>ATM / bank charges</T><T v="caption">{m(t.fee.amount)} · {t.fee.mode === 'payer' ? 'paid by the payer' : 'split like the expense'}</T></Row>}
        <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Paid with</T><T v="caption">{t.payment_method ?? 'Not set'}</T></Row>
        <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Created</T><T v="caption">{fmtDateTime(t.created_at)}</T></Row>
        <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Last modified</T><T v="caption">{fmtDateTime(t.updated_at)}</T></Row>
        {t.source_id && <Row style={{ marginTop: 6 }}><T v="caption" color={c.sub} style={{ flex: 1 }}>Imported reference</T><T v="caption" lines={1}>{t.source_id.slice(0, 8)}</T></Row>}
      </Card>

      <View style={{ gap: space.sm }}>
        {atts.map((a) => (
          <View key={a.id}>
            <Image source={{ uri: a.uri }} style={{ width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: c.cardAlt }} resizeMode="cover" accessibilityLabel="Receipt" />
            <Pressable onPress={() => confirm('Remove receipt?', 'The image will be removed from this transaction.', 'Remove', () => act(() => R.deleteAttachment(a.id), 'Receipt removed'))}
              style={{ position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 16, padding: 6 }} accessibilityLabel="Remove receipt"><X size={16} color="#fff" /></Pressable>
          </View>
        ))}
        <Button variant="ghost" title="Attach receipt photo" icon={<Paperclip size={16} color={c.primary} />} onPress={attach} />
      </View>
    </Screen>
  );
}
