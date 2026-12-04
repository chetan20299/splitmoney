import * as R from '../db/repo';
import { settlementPlan } from '../core/split';
import { formatMoney, sum } from '../core/money';
import { fmtDate, monthLabel } from '../state/settings';
import { BRAND } from '../config/brand';
import { printHtml } from './files';
import { logExport } from '../db/transfer';
import { logoSvg } from '../ui/logo';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const LOGO = logoSvg(34);

type Cell = string | { v: string; cls?: string };
export type Block =
  | { kind: 'kv'; heading?: string; items: [string, string, string?][] }
  | { kind: 'table'; heading: string; cols: { h: string; right?: boolean; w?: string }[]; rows: Cell[][]; empty?: string }
  | { kind: 'note'; text: string };

/** Pure HTML builder: A4, repeating thead, rows never split, page numbers (Chromium print engines). */
export function reportHtml(title: string, subtitle: string, blocks: Block[]): string {
  const body = blocks.map((b) => {
    if (b.kind === 'note') return `<p class="note">${esc(b.text)}</p>`;
    if (b.kind === 'kv') return `${b.heading ? `<h2>${esc(b.heading)}</h2>` : ''}<div class="kv">${b.items.map(([k, v, cls]) => `<div class="kvi"><div class="k">${esc(k)}</div><div class="v ${cls ?? ''}">${esc(v)}</div></div>`).join('')}</div>`;
    const cell = (c: Cell, i: number) => { const o = typeof c === 'string' ? { v: c } : c; return `<td class="${b.cols[i]?.right ? 'r' : ''} ${o.cls ?? ''}">${esc(o.v)}</td>`; };
    return `<h2>${esc(b.heading)}</h2><table><colgroup>${b.cols.map((c) => `<col style="width:${c.w ?? 'auto'}">`).join('')}</colgroup><thead><tr>${b.cols.map((c) => `<th class="${c.right ? 'r' : ''}">${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${
      b.rows.length ? b.rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('') : `<tr><td colspan="${b.cols.length}" class="muted">${esc(b.empty ?? 'No records')}</td></tr>`}</tbody></table>`;
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
@page { size: A4; margin: 16mm 14mm 18mm 14mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9px -apple-system, Roboto, sans-serif; color: #64748B; } @bottom-left { content: "${esc(BRAND.name)} · ${esc(title)}"; font: 9px -apple-system, Roboto, sans-serif; color: #64748B; } }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: -apple-system, Roboto, 'Segoe UI', sans-serif; color: #0F172A; font-size: 10.5px; line-height: 1.4; margin: 0; }
@media screen { body { padding: 28px 24px; max-width: 820px; margin: 0 auto; background: #fff; } }
@media screen and (max-width: 600px) { body { padding: 20px 16px; } table { table-layout: auto; } col { width: auto !important; } th, td { padding: 7px 8px; } }
.hdr { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #172554; padding-bottom: 12px; margin-bottom: 18px; }
.hdr h1 { font-size: 18px; margin: 0; color: #172554; } .hdr .sub { color: #64748B; font-size: 10px; } .hdr .brand { margin-left: auto; text-align: right; color: #64748B; font-size: 9px; }
h2 { font-size: 12px; color: #172554; margin: 22px 0 8px; text-transform: uppercase; letter-spacing: .6px; page-break-after: avoid; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
thead { display: table-header-group; } tr { page-break-inside: avoid; break-inside: avoid; }
th { background: #172554; color: #fff; text-align: left; padding: 7px 10px; font-size: 9.5px; }
td { padding: 7px 10px; border-bottom: 1px solid #E2E8F0; vertical-align: top; word-wrap: break-word; overflow-wrap: break-word; }
tbody tr:nth-child(odd) td { background: #F4F7FE; }
tbody tr:nth-child(even) td { background: #E3EBFB; }
.r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.kv { display: flex; flex-wrap: wrap; gap: 10px; } .kvi { border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; min-width: 120px; flex: 1; }
.k { color: #64748B; font-size: 9px; text-transform: uppercase; } .v { font-size: 13px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
.g { color: #059669; font-weight: 700; } .red { color: #DC2626; font-weight: 700; } .b { color: #2563EB; font-weight: 600; } .o { color: #D97706; font-weight: 600; } .muted { color: #64748B; text-align: center; }
.note { color: #64748B; font-size: 9.5px; }
</style></head><body>
<div class="hdr">${LOGO}<div><h1>${esc(title)}</h1><div class="sub">${esc(subtitle)}</div></div><div class="brand"><b>${esc(BRAND.name)}</b><br/>Generated ${esc(fmtDate(new Date().toISOString().slice(0, 10)))}</div></div>
${body}
<p class="note" style="margin-top:24px;padding-top:10px;border-top:1px solid #E2E8F0">Generated offline by ${esc(BRAND.name)} v${esc(BRAND.version)}. ${esc(BRAND.tagline)}</p>
</body></html>`;
}

const balCls = (v: number) => (v > 0 ? 'g' : v < 0 ? 'red' : 'b');
/** +₹x for money coming in, −₹x for money owed. */
const sgn = (v: number, cur: string) => formatMoney(v, cur, { sign: true });
const kindLabel: Record<string, string> = { expense: 'Expense', settlement: 'Settlement', refund: 'Refund', adjustment: 'Adjustment' };

export function groupReportBlocks(groupId: string, from?: string, to?: string): { title: string; subtitle: string; blocks: Block[] } {
  const g = R.getGroup(groupId)!;
  const cur = g.currency;
  const m = (v: number) => formatMoney(v, cur);
  const members = R.groupMembers(groupId);
  const name = new Map(members.map((p) => [p.id, p.name + (p.is_self ? ' (You)' : '')]));
  const bal = R.groupBalances(groupId);
  const contrib = new Map(R.groupContributions(groupId).map((c) => [c.person_id, c]));
  const stats = R.groupStats(groupId);
  const who = (t: R.Txn, k: 'paid' | 'owed') => t.shr.filter((s) => s[k] > 0).map((s) => R.getPerson(s.personId)?.name ?? '?').join(', ');
  const txns = R.groupTxns(groupId).filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((t) => ({ ...t, payers: who(t, 'paid'), parts: who(t, 'owed') }));
  const plan = settlementPlan(bal);
  return {
    title: g.name,
    subtitle: `Group report · ${from || to ? `${from ? fmtDate(from) : 'Start'} – ${to ? fmtDate(to) : 'Today'}` : stats.first ? `${fmtDate(stats.first)} – ${fmtDate(stats.last!)}` : 'No transactions'} · ${members.length} members`,
    blocks: [
      { kind: 'kv', items: [['Total expenses', m(stats.spent)], ['Settled', m(stats.settled), 'b'], ['Transactions', String(stats.count)], ['Pending', m(sum(Object.values(bal).filter((v) => v > 0))), 'o']] },
      { kind: 'table', heading: 'Members & balances', cols: [{ h: 'Member', w: '34%' }, { h: 'Paid', right: true }, { h: 'Share', right: true }, { h: 'Balance', right: true }],
        rows: members.map((mm) => [name.get(mm.id)!, m(contrib.get(mm.id)?.paid ?? 0), m(contrib.get(mm.id)?.share ?? 0), { v: sgn(bal[mm.id] ?? 0, cur), cls: balCls(bal[mm.id] ?? 0) }]) },
      { kind: 'table', heading: 'Pending payments (suggested settlement)', cols: [{ h: 'From' }, { h: 'To' }, { h: 'Amount', right: true }],
        rows: plan.map((x) => [name.get(x.from) ?? '?', name.get(x.to) ?? '?', { v: m(x.amount), cls: 'o' }]), empty: 'All settled up' },
      { kind: 'table', heading: 'Completed settlements', cols: [{ h: 'Date', w: '16%' }, { h: 'Details' }, { h: 'Amount', right: true, w: '20%' }],
        rows: txns.filter((t) => t.kind === 'settlement' && t.status === 'active').map((t) => [fmtDate(t.date), t.description, { v: m(t.amount), cls: 'b' }]), empty: 'No settlements yet' },
      { kind: 'table', heading: 'Transactions', cols: [{ h: 'Date', w: '13%' }, { h: 'Description', w: '25%' }, { h: 'Type', w: '12%' }, { h: 'Paid by', w: '17%' }, { h: 'Split between', w: '18%' }, { h: 'Amount', right: true, w: '15%' }],
        rows: txns.map((t) => [fmtDate(t.date), t.description + (t.status === 'cancelled' ? ' (cancelled)' : ''), kindLabel[t.kind], t.payers ?? '', t.parts ?? '',
          { v: m(t.amount), cls: t.status === 'cancelled' ? 'muted' : t.kind === 'settlement' ? 'b' : t.kind === 'refund' ? 'g' : '' }]) },
      { kind: 'table', heading: 'Final settlement summary', cols: [{ h: 'Member' }, { h: 'Status' }, { h: 'Amount', right: true }],
        rows: members.map((mm) => { const v = bal[mm.id] ?? 0; return [name.get(mm.id)!, { v: v > 0 ? 'To receive' : v < 0 ? 'To pay' : 'Settled', cls: v > 0 ? 'g' : v < 0 ? 'red' : 'b' }, { v: sgn(v, cur), cls: balCls(v) }]; }) },
    ],
  };
}

function loanRows(ls: R.LoanSummary[], cur: string) {
  const m = (v: number) => formatMoney(v, cur);
  return ls.map((l) => [fmtDate(l.date), l.person_name, l.label || l.type, m(l.amount), { v: m(l.repaid), cls: 'b' }, { v: l.outstanding ? sgn(l.direction === 'out' ? l.outstanding : -l.outstanding, cur) : m(0), cls: l.outstanding ? (l.direction === 'out' ? 'g' : 'red') : 'b' }, l.due_date ? fmtDate(l.due_date) : '—']);
}
const LOAN_COLS = [{ h: 'Date', w: '13%' }, { h: 'Person', w: '19%' }, { h: 'Type', w: '11%' }, { h: 'Amount', right: true }, { h: 'Repaid', right: true }, { h: 'Outstanding', right: true }, { h: 'Due', w: '13%' }];

export function loansReportBlocks(direction: 'out' | 'in', currency: string) {
  const m = (v: number) => formatMoney(v, currency);
  const ls = R.listLoans({ direction });
  const t = R.personalTotals();
  return {
    title: direction === 'out' ? 'Personal lending' : 'Personal borrowing',
    subtitle: `${ls.length} records`,
    blocks: [
      { kind: 'kv', items: direction === 'out'
        ? [['Total lent', m(t.lent)], ['Received back', m(t.received), 'b'], ['Outstanding receivable', m(t.receivable), 'g'], ['Overdue', m(t.overdue), 'red']]
        : [['Total borrowed', m(t.borrowed)], ['Paid back', m(t.paid), 'b'], ['Outstanding payable', m(t.payable), 'red']] },
      { kind: 'table', heading: 'Records', cols: LOAN_COLS, rows: loanRows(ls, currency) },
    ] as Block[],
  };
}

export function personReportBlocks(personId: string, currency: string) {
  const p = R.getPerson(personId)!;
  const gb = R.personGroupBalances(personId);
  const ls = R.listLoans({ personId });
  const hist = R.listHistory({ personId }, 5000, 0);
  return {
    title: p.name,
    subtitle: `Person statement${p.phone ? ' · ' + p.phone : ''}`,
    blocks: [
      { kind: 'table', heading: 'Group balances', cols: [{ h: 'Group' }, { h: 'Balance', right: true }], rows: gb.map((g) => [g.name, { v: formatMoney(g.balance, g.currency, { sign: true }), cls: balCls(g.balance) }]), empty: 'Not in any group' },
      { kind: 'table', heading: 'Personal lending & borrowing', cols: LOAN_COLS, rows: loanRows(ls, currency), empty: 'No personal records' },
      { kind: 'table', heading: 'Activity', cols: [{ h: 'Date', w: '15%' }, { h: 'Description' }, { h: 'Group / Ledger', w: '22%' }, { h: 'Amount', right: true, w: '18%' }],
        rows: hist.map((h) => [fmtDate(h.date), h.description, h.src === 'txn' ? h.ctx : 'Personal', { v: formatMoney(h.amount, h.currency ?? currency), cls: h.type === 'settlement' || h.src === 'payment' ? 'b' : '' }]) },
    ] as Block[],
  };
}

export function monthlyReportBlocks(ym: string, currency: string) {
  const [y, mo] = ym.split('-').map(Number);
  const from = `${ym}-01`, to = `${ym}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}`;
  const rows = R.listHistory({ from, to }, 100000, 0).reverse();
  const m = (v: number, c?: string | null) => formatMoney(v, c ?? currency);
  const spent = sum(rows.filter((r) => r.src === 'txn' && r.status !== 'cancelled').map((r) => (r.type === 'expense' ? r.amount : r.type === 'refund' ? -r.amount : 0)));
  return {
    title: `Statement · ${monthLabel(ym)}`,
    subtitle: `${fmtDate(from)} – ${fmtDate(to)} · ${rows.length} entries`,
    blocks: [
      { kind: 'kv', items: [['Group expenses', m(spent)], ['Entries', String(rows.length)]] },
      { kind: 'table', heading: 'All transactions', cols: [{ h: 'Date', w: '13%' }, { h: 'Description', w: '32%' }, { h: 'Group / Person', w: '20%' }, { h: 'Status', w: '13%' }, { h: 'Amount', right: true }],
        rows: rows.map((r) => [fmtDate(r.date), r.description, r.ctx, { v: r.status, cls: r.status === 'settled' ? 'b' : r.status === 'cancelled' ? 'muted' : 'o' }, { v: (r.status === 'cancelled' || r.type === 'settlement' || r.src === 'payment' || !r.my_net ? '' : r.my_net > 0 ? '+' : '−') + m(r.amount, r.currency), cls: r.status === 'cancelled' ? 'muted' : r.type === 'settlement' || r.src === 'payment' ? 'b' : r.my_net > 0 ? 'g' : r.my_net < 0 ? 'red' : '' }]) },
    ] as Block[],
  };
}

export function fullStatementBlocks(currency: string) {
  const d = R.dashboard();
  const m = (v: number) => formatMoney(v, currency);
  const lent = loansReportBlocks('out', currency), borrowed = loansReportBlocks('in', currency);
  return {
    title: 'Complete financial statement',
    subtitle: `${d.groups.length} groups · ${d.people} people`,
    blocks: [
      { kind: 'kv', items: [['You will receive', sgn(d.receivable, currency), 'g'], ['You owe', sgn(-d.payable, currency), 'red'], ['Net', sgn(d.receivable - d.payable, currency), balCls(d.receivable - d.payable)], ['Total group expenses', m(d.totalExpenses)]] },
      { kind: 'table', heading: 'Groups', cols: [{ h: 'Group' }, { h: 'Members', right: true, w: '12%' }, { h: 'Total spent', right: true }, { h: 'Your balance', right: true }],
        rows: d.groups.map((g) => [g.name, String(g.members), formatMoney(g.total_spent, g.currency), { v: formatMoney(g.my_balance, g.currency, { sign: true }), cls: balCls(g.my_balance) }]) },
      { ...(lent.blocks[1] as any), heading: 'Lending' },
      { ...(borrowed.blocks[1] as any), heading: 'Borrowing' },
    ] as Block[],
  };
}

/** Opens the browser's print sheet for the report: "Save as PDF", print, or share from there. */
export async function exportPdf(r: { title: string; subtitle: string; blocks: Block[] }, meta: { scope: string; groupId: string | null }) {
  logExport(meta.scope, meta.groupId, 'pdf', `${r.title}.pdf`);
  await printHtml(reportHtml(r.title, r.subtitle, r.blocks).replace('<title></title>', '').replace('<head>', `<head><title>${esc(BRAND.name)} - ${esc(r.title)}</title>`));
}
