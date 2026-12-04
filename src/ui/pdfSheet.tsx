// PDF reports: opens instantly with a live preview and a "creating" animation, then Share / Download the real PDF file.
import React from 'react';
import { Modal, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { useTheme, type, space, radius } from './theme';
import { Button, IconButton, Logo, showError } from './kit';
import { X, Share2, Download, ExternalLink, CircleCheck } from './icons';
import { reportHtml, type Block } from '../services/pdf';
import { buildPdf } from '../services/pdfFile';
import { shareFile, safeName, stamp, isIOS, fmtBytes } from '../services/files';
import { logExport } from '../db/transfer';
import { fmtDate } from '../state/settings';

type S = {
  open: boolean; title: string; html: string; status: 'working' | 'ready' | 'error';
  file: File | null; pages: number; run: number; note: string;
};
const usePdf = create<S>(() => ({ open: false, title: '', html: '', status: 'working', file: null, pages: 0, run: 0, note: '' }));

export type Report = { title: string; subtitle: string; blocks: Block[] };

/** Show the report immediately and build its PDF in the background. Resolves once the file is ready. */
export async function openPdf(r: Report, meta: { scope: string; groupId: string | null }) {
  const run = usePdf.getState().run + 1;
  usePdf.setState({ open: true, title: r.title, html: reportHtml(r.title, r.subtitle, r.blocks), status: 'working', file: null, pages: 0, run, note: '' });
  await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0))); // let the sheet paint first
  try {
    const { blob, pages } = await buildPdf(r.title, r.subtitle, r.blocks, fmtDate(new Date().toISOString().slice(0, 10)));
    if (usePdf.getState().run !== run) return; // closed or replaced meanwhile
    const file = new File([blob], `${safeName(r.title)}-${stamp()}.pdf`, { type: 'application/pdf' });
    logExport(meta.scope, meta.groupId, 'pdf', file.name);
    usePdf.setState({ status: 'ready', file, pages });
  } catch (e) {
    if (usePdf.getState().run !== run) return;
    usePdf.setState({ status: 'error' });
    showError(e);
  }
}

const close = () => usePdf.setState((s) => ({ open: false, file: null, run: s.run + 1 }));

export function PdfHost() {
  const c = useTheme();
  const s = usePdf();
  if (!s.open) return null;
  const ready = s.status === 'ready' && !!s.file;

  const saved = (r: string) => usePdf.setState({ note: r === 'shared' ? 'Shared ✓' : r === 'downloaded' ? (isIOS ? 'Saved — find it in the Files app › Downloads' : `Saved to Downloads › ${s.file!.name}`) : '' });
  const share = async () => saved(await shareFile(s.file!, true));
  const download = async () => saved(await shareFile(s.file!, false));
  const openTab = () => { const u = URL.createObjectURL(s.file!); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 120_000); };

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'bottom', 'left', 'right']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
          <IconButton icon={<X size={20} color={c.text} />} onPress={close} label="Close PDF" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.heading, { color: c.text }]} numberOfLines={1}>{s.title}</Text>
            <Text style={[type.caption, { color: c.sub }]} numberOfLines={1}>PDF report · A4</Text>
          </View>
          {ready && !isIOS && <IconButton icon={<ExternalLink size={19} color={c.text} />} onPress={openTab} label="Open PDF" />}
        </View>

        {/* Status: animated while the file is created, then what was made. */}
        <View accessibilityLiveRegion="polite" style={{ marginHorizontal: space.lg, marginBottom: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
          borderRadius: radius.md, backgroundColor: ready ? c.greenSoft : c.primarySoft }}>
          {ready ? <CircleCheck size={26} color={c.green} /> : <Logo size={26} animate="spin" tile={false} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.bodyStrong, { color: c.text }]}>{ready ? 'PDF ready' : s.status === 'error' ? 'Could not create the PDF' : 'Creating your PDF…'}</Text>
            <Text style={[type.caption, { color: c.sub }]} numberOfLines={2}>
              {ready && s.note ? s.note : ready ? `${s.pages} page${s.pages > 1 ? 's' : ''} · ${fmtBytes(s.file!.size)} · share it or save it below` : s.status === 'error' ? 'Close and try again' : 'Preview below — the file takes a moment'}
            </Text>
          </View>
        </View>

        <View style={{ flex: 1, marginHorizontal: space.lg, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.border, backgroundColor: '#fff' }}>
          <iframe title="Report preview" srcDoc={s.html} style={{ border: 0, width: '100%', height: '100%', background: '#fff' }} />
        </View>

        <View style={{ flexDirection: 'row', gap: space.sm, padding: space.lg }}>
          <Button title="Download" variant="secondary" icon={<Download size={18} color={c.dark ? '#BFDBFE' : c.primary} />} onPress={download} loading={!ready && s.status === 'working'} disabled={!ready} style={{ flex: 1 }} />
          <Button title="Share PDF" icon={<Share2 size={18} color="#fff" />} onPress={share} loading={!ready && s.status === 'working'} disabled={!ready} style={{ flex: 1 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
