import { buildPackage } from '../db/transfer';
import { encryptPackage, toCsv } from '../core/exchange';
import { toInput } from '../core/money';
import * as R from '../db/repo';
import { BRAND } from '../config/brand';
import { shareText } from './files';
import { groupReportBlocks, fullStatementBlocks } from './pdf';
import { openPdf as exportPdf } from '../ui/pdfSheet';

export type Format = 'json' | 'bluetooth' | 'csv' | 'pdf';
export type ShareOpts = { scope: 'group' | 'full'; groupId?: string; format: Format; includeContactInfo: boolean; password?: string; currency: string };

function csvFor(groupId?: string) {
  const txns = groupId ? R.groupTxns(groupId) : R.listGroups(false).concat(R.listGroups(true)).flatMap((g) => R.groupTxns(g.id));
  const rows = [...txns].sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at)).map((t) => {
    const g = R.getGroup(t.group_id)!;
    return { ...t, grp: g.name, currency: g.currency, shares: t.shr.map((s) => `${R.getPerson(s.personId)?.name ?? '?'} paid ${s.paid} owes ${s.owed}`).join('; ') || null };
  });
  const out: (string | number | null)[][] = [['Date', 'Group', 'Type', 'Description', 'Amount', 'Currency', 'Paid in', 'Original amount', 'Rate', 'Status', 'Participants (paise)', 'ID']];
  for (const r of rows) out.push([r.date, r.grp, r.kind, r.description, toInput(r.amount), r.currency, r.fx?.currency ?? r.currency, toInput(r.fx ? r.fx.amount + (r.fx.fee ?? 0) : r.amount), r.fx?.rate ?? 1, r.status, r.shares, r.id]);
  if (!groupId) {
    out.push([], ['Personal ledger'], ['Date', 'Person', 'Direction', 'Type', 'Amount', 'Repaid', 'Outstanding', 'Due date', 'ID']);
    for (const l of R.listLoans()) out.push([l.date, l.person_name, l.direction === 'out' ? 'given' : 'received', l.type, toInput(l.amount), toInput(l.repaid), toInput(l.outstanding), l.due_date, l.id]);
  }
  return toCsv(out);
}

export async function runShare(o: ShareOpts) {
  const g = o.groupId ? R.getGroup(o.groupId) : null;
  const base = o.scope === 'group' ? `${BRAND.name}-${g?.name ?? 'group'}` : `${BRAND.name}-backup`;
  const meta = { scope: o.scope, groupId: o.groupId ?? null };
  if (o.format === 'pdf') return exportPdf(o.scope === 'group' ? groupReportBlocks(o.groupId!) : fullStatementBlocks(o.currency), meta);
  if (o.format === 'csv') return shareText(base, csvFor(o.scope === 'group' ? o.groupId : undefined), 'csv', meta);
  const pkg = buildPackage(o.scope === 'group' ? { scope: 'group', groupId: o.groupId!, includeContactInfo: o.includeContactInfo } : { scope: 'full', includeContactInfo: o.includeContactInfo }, BRAND.version);
  let json = JSON.stringify(pkg);
  if (o.password) json = await encryptPackage(json, o.password);
  return shareText(base, json, o.format, meta);
}

