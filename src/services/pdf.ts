import * as R from '../db/repo';
import { settlementPlan } from '../core/split';
import { formatMoney as fmMoney, sum, currencySymbol } from '../core/money';
import { rateInfo } from './rates';
import { PERIOD_PER, daysLabel } from '../core/interest';
import { fmtDate, monthLabel } from '../state/settings';
import { BRAND } from '../config/brand';
import { logoSvg } from '../ui/logo';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const LOGO = logoSvg(34);

/** The PDF font (Noto Sans subset) draws ₹ € £ ¥ and ASCII; any other symbol (₫, ฿…) prints as the code: "VND 520,000". */
const formatMoney = (v: number, cur: string, o?: Parameters<typeof fmMoney>[2]) => {
  const t = fmMoney(v, cur, o);
  return /^[\x20-\x7E₹€£¥\u2212\u00A0]*$/.test(t) ? t : t.replace(currencySymbol(cur).trim(), cur + ' ');
};
/** Original amount of an entry paid in another currency, and its rate: "VND 520,000" / "@ ₹0.003564". */
const origCell = (fx: R.Fx, groupCur: string) => `${formatMoney(fx.amount + (fx.fee ?? 0), fx.currency)}\n@ ${formatMoney(0, groupCur).replace(/[\d.,]+/, '')}${Number(fx.rate.toPrecision(4))}`;

/** Group money in the report: recorded in the group currency, optionally shown in another one at today's (or a locked) rate. */
function viewOf(g: R.Group, show?: string) {
  const r = show && show !== g.currency ? rateInfo(g.currency, show) : null;
  const cur = r ? show! : g.currency, k = r?.rate ?? 1;
  const cv = (v: number) => Math.round(v * k);
  return { cur, converted: !!r, k, m: (v: number) => formatMoney(cv(v), cur), s: (v: number) => formatMoney(cv(v), cur, { sign: true }),
    note: r ? `Amounts shown in ${show} at 1 ${g.currency} = ${formatMoney(0, show!).replace(/[\d.,]+/, '')}${Number(r.rate.toPrecision(5))} (${r.source === 'locked' ? 'your locked rate' : `rate of ${r.date ? fmtDate(r.date) : 'today'}`}). Recorded in ${g.currency}; entries paid in another currency also show the original amount.` : null };
}

type Cell = string | { v: string; cls?: string };
export type Block =
  | { kind: 'kv'; heading?: string; items: [string, string, string?][] }
  | { kind: 'table'; heading: string; cols: { h: string; right?: boolean; w?: string }[]; rows: Cell[][]; empty?: string }
  | { kind: 'note'; text: string }
  | { kind: 'page'; title?: string }; // start a new page (never leaves a blank one), with an optional section title

/** Pure HTML builder: A4, repeating thead, rows never split, page numbers (Chromium print engines). */
export function reportHtml(title: string, subtitle: string, blocks: Block[]): string {
  const body = blocks.map((b) => {
    if (b.kind === 'note') return `<p class="note">${esc(b.text)}</p>`;
    if (b.kind === 'page') return `<div style="page-break-before:always"></div>${b.title ? `<h1 style="font-size:16px;color:#172554">${esc(b.title)}</h1>` : ''}`;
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
<p class="note" style="margin-top:24px;padding-top:10px;border-top:1px solid #E2E8F0">Generated offline by ${esc(BRAND.name)} v${esc(BRAND.version)}. ${esc(BRAND.tagline)}<br/>Developed by ${esc(BRAND.createdBy)} · Contact: ${esc(BRAND.email)}</p>
</body></html>`;
}

const balCls = (v: number) => (v > 0 ? 'g' : v < 0 ? 'red' : 'b');
/** +₹x for money coming in, −₹x for money owed. */
const sgn = (v: number, cur: string) => formatMoney(v, cur, { sign: true });
const kindLabel: Record<string, string> = { expense: 'Expense', settlement: 'Settlement', refund: 'Refund', adjustment: 'Adjustment' };

const NOT_SET = 'Not set';
/** Expenses and settlements per payment method (refunds count against expenses). */
function byMethodRows(ts: { kind: string; amount: number; payment_method: string | null }[], m: (v: number) => string) {
  const acc = new Map<string, { exp: number; set: number; n: number }>();
  for (const t of ts) {
    const k = t.payment_method || NOT_SET, r = acc.get(k) ?? acc.set(k, { exp: 0, set: 0, n: 0 }).get(k)!;
    if (t.kind === 'settlement') r.set += t.amount; else r.exp += t.kind === 'refund' ? -t.amount : t.amount;
    r.n++;
  }
  return [...acc].sort((a, b) => (a[0] === NOT_SET ? 1 : b[0] === NOT_SET ? -1 : b[1].exp + b[1].set - a[1].exp - a[1].set))
    .map(([k, v]) => [k, m(v.exp), { v: m(v.set), cls: 'b' }, String(v.n)] as Cell[]);
}

export type GroupReportFilter = R.HistoryFilter;

/** One member's own statement inside a group: what they paid, their share per category, and every entry they are in. */
function memberBlocks(groupId: string, pid: string, show?: string): Block[] {
  const g = R.getGroup(groupId)!, V = viewOf(g, show), m = V.m;
  const bal = R.groupBalances(groupId)[pid] ?? 0, c = R.groupContributions(groupId).find((x) => x.person_id === pid);
  const unpaid = R.groupInterest(groupId)[pid] ?? 0;
  const txns = R.groupTxns(groupId).filter((t) => t.shr.some((s) => s.personId === pid))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  const active = txns.filter((t) => t.status === 'active');
  const nm = (id: string) => R.getPerson(id)?.name ?? '?';
  const settledOut = sum(active.filter((t) => t.kind === 'settlement').flatMap((t) => t.shr.filter((s) => s.personId === pid).map((s) => s.paid)));
  const settledIn = sum(active.filter((t) => t.kind === 'settlement').flatMap((t) => t.shr.filter((s) => s.personId === pid).map((s) => s.owed)));
  const cat = new Map<string, { v: number; n: number }>();
  for (const t of active) if (t.kind === 'expense' || t.kind === 'refund') {
    const s = t.shr.find((x) => x.personId === pid)!, k = R.categoryName(t.category) || 'Other', r = cat.get(k) ?? cat.set(k, { v: 0, n: 0 }).get(k)!;
    r.v += t.kind === 'refund' ? -s.owed : s.owed; if (s.owed) r.n++;
  }
  const share = c?.share ?? 0;
  return [
    { kind: 'kv', items: [['Paid', m(c?.paid ?? 0)], ['Own share', m(share)], ['Balance', V.s(bal), balCls(bal)], [bal < 0 ? 'Pending for' : 'Group running', daysLabel(R.groupDays(groupId))],
      ['Settled: paid', m(settledOut), 'b'], ['Settled: received', m(settledIn), 'b'], ...(unpaid ? [['Interest unpaid', m(unpaid), 'o']] as [string, string, string?][] : []), ['Entries', String(txns.length)]] },
    { kind: 'table', heading: 'Own share by category', cols: [{ h: 'Category', w: '46%' }, { h: 'Entries', right: true, w: '14%' }, { h: 'Own share', right: true }, { h: 'Of total', right: true, w: '14%' }],
      rows: [...cat].filter(([, v]) => v.v).sort((a, b) => b[1].v - a[1].v).map(([k, v]) => [k, String(v.n), m(v.v), share ? `${Math.round((v.v / share) * 100)}%` : '—']), empty: 'No expenses shared' },
    { kind: 'table', heading: 'All entries', cols: [{ h: 'Date', w: '12%' }, { h: 'Description', w: '27%' }, { h: 'Category', w: '13%' }, { h: 'Paid', right: true }, { h: 'Share', right: true }, { h: 'Effect', right: true }],
      rows: txns.map((t) => {
        const s = t.shr.find((x) => x.personId === pid)!, eff = R.signed(t.kind, s), off = t.status === 'cancelled';
        const what = t.kind === 'settlement' ? (s.paid ? `Paid ${nm(t.shr.find((x) => x.owed)!.personId)}` : `Received from ${nm(t.shr.find((x) => x.paid)!.personId)}`) : t.description;
        return [fmtDate(t.date), what + (t.kind === 'refund' ? ' · Refund' : '') + (off ? ' (cancelled)' : '') + (t.fx ? ` · paid ${R.fxLabel(t.fx)}` : ''),
          t.kind === 'settlement' ? 'Settlement' : R.categoryName(t.category) || '—', s.paid ? m(s.paid) : '—', s.owed ? m(s.owed) : '—',
          { v: off ? m(0) : V.s(eff), cls: off ? 'muted' : t.kind === 'settlement' ? 'b' : balCls(eff) }];
      }), empty: 'No entries' },
    { kind: 'note', text: 'Effect: + means the group owes them more, − means they owe more. Paid with settlements and refunds included.' },
  ];
}

/** A single member's statement for one group (its own PDF). */
export function groupMemberReportBlocks(groupId: string, pid: string, show?: string) {
  const g = R.getGroup(groupId)!, p = R.getPerson(pid)!, V = viewOf(g, show);
  return { title: `${g.name} · ${p.name}`, subtitle: `Member statement · ${fmtDate(R.groupStart(groupId))} – today · ${V.cur}`, blocks: [...(V.note ? [{ kind: 'note', text: V.note } as Block] : []), ...memberBlocks(groupId, pid, show)] };
}

/** Group report. With a filter (dates, type, category, payment method, member, search) it covers only the matching entries. */
export function groupReportBlocks(groupId: string, filter?: GroupReportFilter, filterLabel?: string, show?: string): { title: string; subtitle: string; blocks: Block[] } {
  const g = R.getGroup(groupId)!;
  const V = viewOf(g, show), m = V.m;
  const members = R.groupMembers(groupId);
  const name = new Map(members.map((p) => [p.id, p.name + (p.is_self ? ' (You)' : '')]));
  const pname = (id: string) => name.get(id) ?? R.getPerson(id)?.name ?? '?';
  const bal = R.groupBalances(groupId);
  const contrib = new Map(R.groupContributions(groupId).map((c) => [c.person_id, c]));
  const stats = R.groupStats(groupId);
  const who = (t: R.Txn, k: 'paid' | 'owed') => t.shr.filter((s) => s[k] > 0).map((s) => R.getPerson(s.personId)?.name ?? '?').join(', ');
  const filtered = !!filter && Object.values(filter).some((v) => (Array.isArray(v) ? v.length : v != null && v !== ''));
  const keep = filtered ? new Set(R.listHistory({ ...filter, groupId }, 1e6, 0).map((r) => r.id)) : null;
  const txns = R.groupTxns(groupId).filter((t) => !keep || keep.has(t.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
    .map((t) => ({ ...t, payers: who(t, 'paid'), parts: who(t, 'owed') }));
  const active = txns.filter((t) => t.status === 'active');
  const spent = sum(active.map((t) => (t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0)));
  const settledAmt = sum(active.filter((t) => t.kind === 'settlement').map((t) => t.amount));
  const dates = txns.map((t) => t.date);

  // Who paid how much with which method (expenses only, refunds subtract).
  const pm = new Map<string, number>();
  for (const t of active) if (t.kind !== 'settlement') for (const s of t.shr) if (s.paid > 0) {
    const k = s.personId + '\u0000' + (t.payment_method || NOT_SET);
    pm.set(k, (pm.get(k) ?? 0) + (t.kind === 'refund' ? -s.paid : s.paid));
  }
  const pmRows = [...pm].map(([k, v]) => { const [pid, meth] = k.split('\u0000'); return { who: pname(pid), meth, v }; })
    .sort((a, b) => a.who.localeCompare(b.who) || b.v - a.v).map((x) => [x.who, x.meth, m(x.v)] as Cell[]);

  // Spending per category.
  const cat = new Map<string, number>();
  for (const t of active) if (t.kind !== 'settlement') { const k = R.categoryName(t.category) || 'Other'; cat.set(k, (cat.get(k) ?? 0) + (t.kind === 'refund' ? -t.amount : t.amount)); }
  const catRows = [...cat].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, m(v), spent ? `${Math.round((v / spent) * 100)}%` : '—'] as Cell[]);

  // Spending per currency it was paid in, against what it was recorded as.
  const anyFx = txns.some((t) => t.fx);
  const byCur = new Map<string, { n: number; orig: number; rec: number }>();
  for (const t of active) if (t.kind === 'expense' || t.kind === 'refund') {
    const k = t.fx?.currency ?? g.currency, sg = t.kind === 'refund' ? -1 : 1, r = byCur.get(k) ?? byCur.set(k, { n: 0, orig: 0, rec: 0 }).get(k)!;
    r.n++; r.orig += sg * (t.fx ? t.fx.amount + (t.fx.fee ?? 0) : t.amount); r.rec += sg * t.amount;
  }
  const gsym = formatMoney(0, g.currency).replace(/[\d.,]+/, '');
  const curTable: Block | null = byCur.size > 1 || anyFx ? { kind: 'table', heading: 'Spending by currency paid in',
    cols: [{ h: 'Currency', w: '18%' }, { h: 'Entries', right: true, w: '10%' }, { h: 'Paid', right: true }, { h: `Recorded (${V.cur})`, right: true }, { h: `Avg rate (${g.currency})`, right: true, w: '17%' }, { h: `Today (${g.currency})`, right: true, w: '15%' }],
    rows: [...byCur].sort((a, b) => b[1].rec - a[1].rec).map(([k, v]) => {
      const today = k === g.currency ? null : rateInfo(k, g.currency);
      return [k === g.currency ? `${k} (group)` : k, String(v.n), formatMoney(v.orig, k), { v: m(v.rec), cls: 'b' },
        k === g.currency ? '—' : v.orig ? `${gsym}${Number((v.rec / v.orig).toPrecision(4))}` : '—', today ? `${gsym}${Number(today.rate.toPrecision(4))}` : '—'];
    }) } : null;
  // What exchanged money really cost (INR → USD → VND), against today's market rate.
  const costs = [...R.exchangeCosts(groupId)];
  const chainTable: Block | null = costs.length ? { kind: 'table', heading: 'How your money was converted',
    cols: [{ h: 'Currency', w: '12%' }, { h: 'Route', w: '26%' }, { h: 'You got', right: true }, { h: `It cost (${g.currency})`, right: true }, { h: `Your rate (${g.currency})`, right: true, w: '14%' }, { h: 'Market today', right: true, w: '15%' }],
    rows: costs.map(([k, x]) => {
      const mk = rateInfo(k, g.currency), diff = mk ? (x.rate / mk.rate - 1) * 100 : null;
      return [k, x.path.join(' › '), formatMoney(x.got, k), formatMoney(Math.round(x.cost), g.currency), { v: `${gsym}${Number(x.rate.toPrecision(4))}`, cls: 'b' },
        mk ? { v: `${gsym}${Number(mk.rate.toPrecision(4))}${diff != null && Math.abs(diff) >= 0.5 ? `\n${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}% ${diff > 0 ? 'dearer' : 'cheaper'}` : ''}`, cls: diff != null && diff > 0.5 ? 'o' : '' } : '—'];
    }) } : null;
  const fxBlocks = [curTable, chainTable, ...(chainTable ? [{ kind: 'note', text: 'Your rate = what each unit really cost through your exchanges (several exchanges are averaged). Use it on an expense with “Use your exchange rate” so the group shares the true cost.' } as Block] : [])].filter(Boolean) as Block[];

  const txnTable: Block = { kind: 'table', heading: filtered ? 'Matching transactions' : 'Transactions',
    cols: [{ h: 'Date', w: '11%' }, { h: 'Description', w: anyFx ? '16%' : '21%' }, { h: 'Category', w: '11%' }, { h: 'Paid by', w: anyFx ? '12%' : '14%' }, { h: 'Split between', w: anyFx ? '13%' : '16%' }, { h: 'Paid with', w: '10%' },
      ...(anyFx ? [{ h: 'Paid in', right: true, w: '14%' }] : []), { h: `Amount (${V.cur})`, right: true }],
    rows: txns.map((t) => [fmtDate(t.date), t.description + (t.kind !== 'expense' ? ` · ${kindLabel[t.kind]}` : '') + (t.status === 'cancelled' ? ' (cancelled)' : '')
        + (t.fee ? ` · incl. ${m(t.fee.amount)} ATM/bank fee${t.fee.mode === 'payer' ? ' (payer)' : ''}` : ''),
      t.kind === 'settlement' ? '—' : R.categoryName(t.category) || '—', t.payers ?? '', t.parts ?? '', t.payment_method || '—',
      ...(anyFx ? [t.fx ? origCell(t.fx, g.currency) : { v: g.currency, cls: 'muted' }] : []),
      { v: m(t.amount), cls: t.status === 'cancelled' ? 'muted' : t.kind === 'settlement' ? 'b' : t.kind === 'refund' ? 'g' : '' }]),
    empty: 'No transactions match' };
  const methodTable: Block = { kind: 'table', heading: 'By payment method', cols: [{ h: 'Paid with' }, { h: 'Expenses', right: true }, { h: 'Settlements', right: true }, { h: 'Entries', right: true, w: '14%' }], rows: byMethodRows(active, m), empty: 'No payments' };
  const whoHowTable: Block = { kind: 'table', heading: 'Who paid how', cols: [{ h: 'Member', w: '40%' }, { h: 'Paid with' }, { h: 'Amount', right: true }], rows: pmRows, empty: 'No expenses' };
  const catTable: Block = { kind: 'table', heading: 'By category', cols: [{ h: 'Category', w: '50%' }, { h: 'Spent', right: true }, { h: 'Share', right: true, w: '16%' }], rows: catRows, empty: 'No expenses' };

  if (filtered) {
    return {
      title: g.name,
      subtitle: `Filtered report · ${filterLabel || 'Custom filter'} · ${txns.length} entr${txns.length === 1 ? 'y' : 'ies'}${dates.length ? ` · ${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}` : ''}`,
      blocks: [
        { kind: 'kv', items: [['Expenses (filtered)', m(spent)], ['Settled (filtered)', m(settledAmt), 'b'], ['Entries', String(txns.length)], ['Group pending', m(sum(Object.values(bal).filter((v) => v > 0))), 'o']] },
        { kind: 'note', text: `Filter: ${filterLabel || 'Custom'}. Totals above cover only the matching entries; “Group pending” is the whole group's open balance.` },
        ...(V.note ? [{ kind: 'note', text: V.note } as Block] : []),
        ...fxBlocks, catTable, methodTable, whoHowTable, txnTable,
      ],
    };
  }
  const plan = settlementPlan(bal);
  // Days: from the day the group started to the day this PDF is made. Interest: unpaid, per member who owes.
  const days = R.groupDays(groupId), unpaid = R.groupInterest(groupId), hasI = !!g.interest;
  const owes = (pid: string) => -(bal[pid] ?? 0);
  const iFor = (from: string, amt: number) => (unpaid[from] && owes(from) > 0 ? Math.round(unpaid[from] * Math.min(1, amt / owes(from))) : 0);
  return {
    title: g.name,
    subtitle: `Group report · ${stats.first ? `${fmtDate(stats.first)} – ${fmtDate(stats.last!)}` : 'No transactions'} · ${members.length} members · running ${daysLabel(days)}`,
    blocks: [
      ...(V.note ? [{ kind: 'note', text: V.note } as Block] : []),
      { kind: 'kv', items: [['Total expenses', m(stats.spent)], ['Settled', m(stats.settled), 'b'], ['Transactions', String(stats.count)], ['Pending', m(sum(Object.values(bal).filter((v) => v > 0))), 'o'],
        ['Running for', daysLabel(days)],
        ...(hasI ? [['Interest', `${(g.interest!.rate / 100).toFixed(2).replace(/\.?0+$/, '')}% ${PERIOD_PER[g.interest!.period]}`], ['Interest unpaid', m(sum(Object.values(unpaid))), 'o']] as [string, string, string?][] : [])] },
      { kind: 'table', heading: 'Members & balances', cols: [{ h: 'Member', w: '30%' }, { h: 'Paid', right: true }, { h: 'Share', right: true }, { h: 'Balance', right: true }, ...(hasI ? [{ h: 'Interest', right: true }] : [])],
        rows: members.map((mm) => [name.get(mm.id)!, m(contrib.get(mm.id)?.paid ?? 0), m(contrib.get(mm.id)?.share ?? 0), { v: V.s(bal[mm.id] ?? 0), cls: balCls(bal[mm.id] ?? 0) },
          ...(hasI ? [unpaid[mm.id] ? { v: m(unpaid[mm.id]), cls: 'o' } : '—'] : [])]) },
      { kind: 'table', heading: 'Pending payments (suggested settlement)', cols: [{ h: 'From' }, { h: 'To' }, { h: 'Pending for', w: '15%' }, { h: 'Amount', right: true }, ...(hasI ? [{ h: '+ Interest', right: true }, { h: 'Total', right: true }] : [])],
        rows: plan.map((x) => [name.get(x.from) ?? '?', name.get(x.to) ?? '?', daysLabel(days), { v: m(x.amount), cls: 'o' },
          ...(hasI ? [m(iFor(x.from, x.amount)), { v: m(x.amount + iFor(x.from, x.amount)), cls: 'o' }] : [])]), empty: 'All settled up' },
      { kind: 'table', heading: 'Completed settlements', cols: [{ h: 'Date', w: '16%' }, { h: 'Details' }, { h: 'Paid with', w: '16%' }, { h: 'Amount', right: true, w: '20%' }],
        rows: txns.filter((t) => t.kind === 'settlement' && t.status === 'active').map((t) => [fmtDate(t.date), t.description, t.payment_method || '—', { v: m(t.amount), cls: 'b' }]), empty: 'No settlements yet' },
      ...fxBlocks, catTable, methodTable, whoHowTable, txnTable,
      ...(R.listExchanges(groupId).length ? [{ kind: 'table', heading: 'Currency exchanges (for reference, not in totals)', cols: [{ h: 'Date', w: '13%' }, { h: 'Gave', right: true }, { h: 'Got', right: true }, { h: 'Rate', w: '22%' }, { h: 'Where / who', w: '24%' }],
        rows: R.listExchanges(groupId).reverse().map((x) => [fmtDate(x.date), formatMoney(x.from_amt, x.from_cur), formatMoney(x.to_amt, x.to_cur), (R.exchangeRate(x) >= 1 ? `1 ${x.from_cur} = ${Number(R.exchangeRate(x).toPrecision(6)).toLocaleString('en-IN')} ${x.to_cur}` : `1 ${x.to_cur} = ${Number((1 / R.exchangeRate(x)).toPrecision(6))} ${x.from_cur}`),
          [x.location, x.person_id ? name.get(x.person_id) ?? R.getPerson(x.person_id)?.name : null].filter(Boolean).join(' · ') || '—']) } as Block] : []),
      { kind: 'table', heading: 'Final settlement summary', cols: [{ h: 'Member' }, { h: 'Status' }, { h: 'Amount', right: true }],
        rows: members.map((mm) => { const v = bal[mm.id] ?? 0; return [name.get(mm.id)!, { v: v > 0 ? 'To receive' : v < 0 ? 'To pay' : 'Settled', cls: v > 0 ? 'g' : v < 0 ? 'red' : 'b' }, { v: V.s(v), cls: balCls(v) }]; }) },
      // Then a new page per member with their own entries and categories.
      ...members.flatMap((mm) => [{ kind: 'page', title: `${name.get(mm.id)} · own statement` } as Block, ...memberBlocks(groupId, mm.id, show)]),
    ],
  };
}

/** Days: open records count to today (the PDF date), settled ones to their last repayment. Interest column only when used. */
function loanRows(ls: R.LoanSummary[], cur: string) {
  const m = (v: number) => formatMoney(v, cur), hasI = ls.some((l) => l.interest);
  return ls.map((l) => [fmtDate(l.date), l.person_name, l.label || l.type, m(l.amount), { v: m(l.repaid - l.written_off), cls: 'b' },
    l.written_off && !l.outstanding ? { v: `${m(0)}\n(${m(l.written_off)} non-returnable)`, cls: 'muted' } : { v: l.outstanding ? sgn(l.direction === 'out' ? l.outstanding : -l.outstanding, cur) : m(0), cls: l.outstanding ? (l.direction === 'out' ? 'g' : 'red') : 'b' },
    ...(hasI ? [l.interest_due ? { v: m(l.interest_due), cls: 'o' } : '—'] : []), { v: String(l.days), cls: l.outstanding ? 'o' : '' }, l.due_date ? fmtDate(l.due_date) : '—', l.payment_method || '—']);
}
const loanCols = (ls: R.LoanSummary[]) => [{ h: 'Date', w: '11%' }, { h: 'Person', w: '15%' }, { h: 'Type', w: '9%' }, { h: 'Amount', right: true }, { h: 'Repaid', right: true }, { h: 'Outstanding', right: true },
  ...(ls.some((l) => l.interest) ? [{ h: 'Interest', right: true }] : []), { h: 'Days', right: true, w: '7%' }, { h: 'Due', w: '11%' }, { h: 'Paid with', w: '10%' }];

/** Money given/taken and repaid, per payment method. */
function loanMethodTable(ls: R.LoanSummary[], direction: 'out' | 'in', m: (v: number) => string): Block {
  const acc = new Map<string, { main: number; back: number }>();
  const add = (k: string | null, f: 'main' | 'back', v: number) => { const key = k || NOT_SET; const r = acc.get(key) ?? acc.set(key, { main: 0, back: 0 }).get(key)!; r[f] += v; };
  for (const l of ls) { add(l.payment_method, 'main', l.amount); for (const p of R.loanPayments(l.id)) add(p.payment_method, 'back', p.amount); }
  return { kind: 'table', heading: 'By payment method', cols: [{ h: 'Paid with' }, { h: direction === 'out' ? 'Given' : 'Taken', right: true }, { h: 'Repaid', right: true }],
    rows: [...acc].sort((a, b) => (a[0] === NOT_SET ? 1 : b[0] === NOT_SET ? -1 : b[1].main - a[1].main)).map(([k, v]) => [k, m(v.main), { v: m(v.back), cls: 'b' }]), empty: 'No records' };
}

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
      ...(ls.some((l) => l.interest_due) ? [{ kind: 'note', text: `Interest due on top: ${m(sum(ls.map((l) => l.interest_due)))}. Days = days since the money was given (to today, or to the last repayment when settled).` }] : [{ kind: 'note', text: 'Days = days since the money was given (to today, or to the last repayment when settled).' }]),
      { kind: 'table', heading: 'Records', cols: loanCols(ls), rows: loanRows(ls, currency) },
      loanMethodTable(ls, direction, m),
    ] as Block[],
    records: { kind: 'table', heading: 'Records', cols: loanCols(ls), rows: loanRows(ls, currency) } as Block,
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
      { kind: 'table', heading: 'Personal lending & borrowing', cols: loanCols(ls), rows: loanRows(ls, currency), empty: 'No personal records' },
      { kind: 'table', heading: 'Activity', cols: [{ h: 'Date', w: '14%' }, { h: 'Description' }, { h: 'Group / Ledger', w: '20%' }, { h: 'Paid with', w: '13%' }, { h: 'Amount', right: true, w: '17%' }],
        rows: hist.map((h) => [fmtDate(h.date), h.description, h.src === 'txn' ? h.ctx : 'Personal', h.method || '—', { v: formatMoney(h.amount, h.currency ?? currency), cls: h.type === 'settlement' || h.src === 'payment' ? 'b' : '' }]) },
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
      { kind: 'table', heading: 'All transactions', cols: [{ h: 'Date', w: '12%' }, { h: 'Description', w: '27%' }, { h: 'Group / Person', w: '18%' }, { h: 'Paid with', w: '11%' }, { h: 'Status', w: '12%' }, { h: 'Amount', right: true }],
        rows: rows.map((r) => [fmtDate(r.date), r.description, r.ctx, r.method || '—', { v: r.status, cls: r.status === 'settled' ? 'b' : r.status === 'cancelled' ? 'muted' : 'o' }, { v: (r.status === 'cancelled' || r.type === 'settlement' || r.src === 'payment' || !r.my_net ? '' : r.my_net > 0 ? '+' : '−') + m(r.amount, r.currency), cls: r.status === 'cancelled' ? 'muted' : r.type === 'settlement' || r.src === 'payment' ? 'b' : r.my_net > 0 ? 'g' : r.my_net < 0 ? 'red' : '' }]) },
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
      { kind: 'table', heading: 'Groups', cols: [{ h: 'Group' }, { h: 'Members', right: true, w: '12%' }, { h: 'Days', right: true, w: '10%' }, { h: 'Total spent', right: true }, { h: 'Your balance', right: true }],
        rows: d.groups.map((g) => [g.name, String(g.members), String(R.groupDays(g.id)), formatMoney(g.total_spent, g.currency), { v: formatMoney(g.my_balance, g.currency, { sign: true }), cls: balCls(g.my_balance) }]) },
      { ...(lent.records as any), heading: 'Lending' },
      { ...(borrowed.records as any), heading: 'Borrowing' },
    ] as Block[],
  };
}
