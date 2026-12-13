import { all, get, put, tx } from './store';
import { Group, Person, Txn, Loan, LoanPayment, Spend, Exchange, Thing, getSelf, listPeople, getGroup, getTxn, groupTxns, cleanCategory, signed, addMember } from './repo';
import { Package, Payload, makePackage, canonical, ImportError } from '../core/exchange';
import { netEffect, TxnKind } from '../core/split';
import { newId, nowIso } from '../core/id';
import { sum } from '../core/money';

/* ======================= EXPORT ======================= */
const PERSON_COLS = ['id', 'name', 'phone', 'notes', 'is_self', 'created_at', 'updated_at'] as const;
const GROUP_COLS = ['id', 'name', 'description', 'category', 'icon', 'color', 'currency', 'archived', 'source_group_id', 'created_at', 'updated_at'] as const;
const TXN_COLS = ['id', 'group_id', 'kind', 'description', 'notes', 'amount', 'split_mode', 'category', 'payment_method', 'date', 'status', 'source_id', 'created_at', 'updated_at'] as const;
const LOAN_COLS = ['id', 'person_id', 'direction', 'type', 'label', 'amount', 'date', 'due_date', 'description', 'notes', 'payment_method', 'created_at', 'updated_at'] as const;
const LP_COLS = ['id', 'loan_id', 'kind', 'amount', 'date', 'note', 'payment_method', 'created_at'] as const;
const pick = (r: any, cols: readonly string[]) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null]));
/** Newer optional fields (interest, currency, fee) only when set, so files without them still open in older versions. */
const withExtra = (r: any, cols: readonly string[]) => ({ ...pick(r, cols), ...Object.fromEntries(['interest', 'fx', 'fee', 'round', 'hidden'].filter((k) => r[k] != null).map((k) => [k, r[k]])) });
const SPEND_COLS = ['id', 'date', 'amount', 'currency', 'category', 'method', 'note', 'created_at', 'updated_at'] as const;
const byDate = (a: Txn, b: Txn) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at);

/** Build an export payload. Group scope contains ONLY that group's data and no personal ledger. */
export function buildPayload(opt: { scope: 'group'; groupId: string; includeContactInfo: boolean } | { scope: 'full'; includeContactInfo: boolean }): Payload {
  const gs = opt.scope === 'group' ? [getGroup(opt.groupId)].filter((g): g is Group => !!g) : all<Group>('groups');
  if (!gs.length && opt.scope === 'group') throw new ImportError('Group not found');
  const txns = (opt.scope === 'group' ? [...groupTxns(opt.groupId)] : all<Txn>('transactions')).sort(byDate);
  const members = gs.flatMap((g) => g.mem.map((m) => ({ group_id: g.id, person_id: m.person_id, joined_at: m.joined_at })));
  const memberIds = new Set(members.map((m) => m.person_id));
  let people: any[] = all<Person>('people').filter((p) => opt.scope === 'full' || memberIds.has(p.id)).map((p) => pick(p, PERSON_COLS));
  if (!opt.includeContactInfo) people = people.map((p) => ({ ...p, phone: null, notes: null }));
  const shares = [...txns].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .flatMap((t) => t.shr.map((s) => ({ txn_id: t.id, person_id: s.personId, paid: s.paid, owed: s.owed, input: s.input })));
  return {
    people, groups: gs.map((g) => withExtra(g, GROUP_COLS)) as any, members, transactions: txns.map((t) => withExtra(t, TXN_COLS)) as any, shares,
    loans: opt.scope === 'full' ? all<Loan>('loans').map((l) => withExtra(l, LOAN_COLS)) as any : [],
    loanPayments: opt.scope === 'full' ? all<LoanPayment>('loan_payments').map((l) => withExtra(l, LP_COLS)) as any : [],
    ...(all<Exchange>('exchanges').some((x) => gs.some((g) => g.id === x.group_id)) ? { exchanges: all<Exchange>('exchanges').filter((x) => gs.some((g) => g.id === x.group_id)).map((x) => ({ ...x, person_id: memberIds.has(x.person_id ?? '') ? x.person_id : null })) as any } : {}),
    ...(opt.scope === 'full' && all('things').length ? { things: all<Thing>('things') as any } : {}),
    ...(opt.scope === 'full' && all('spends').length ? { spends: all<Spend>('spends').map((x) => withExtra(x, SPEND_COLS)) as any } : {}),
  };
}

export const buildPackage = (opt: Parameters<typeof buildPayload>[0], appVersion: string): Package =>
  makePackage(opt.scope, buildPayload(opt), appVersion, opt.includeContactInfo);

/* ======================= IMPORT PLAN ======================= */
export type GroupMode = 'new' | 'merge' | 'copy' | 'skip';
export type GroupPlan = {
  group: Payload['groups'][number];
  existing: Group | null; // conflict target (same original id)
  sameNameGroups: Group[];
  members: { id: string; name: string }[];
  txnCount: number; totalExpenses: number; totalSettlements: number;
  balances: { personId: string; name: string; balance: number }[];
  dateRange: [string, string] | null;
  merge: { newTxns: number; duplicates: number; conflicts: number }; // if merged into `existing`
};
export type PersonPlan = { person: Payload['people'][number]; existingSameId: Person | null; nameMatches: Person[]; defaultLink: string | null };
export type ImportPlan = {
  pkg: Package;
  previousImport: { at: string } | null;
  groups: GroupPlan[];
  people: PersonPlan[];
  loans: { incoming: number; newLoans: number; duplicates: number; newPayments: number };
};
export type Decisions = { groupModes: Record<string, GroupMode>; personLinks: Record<string, string | null> };

const findGroupMatch = (g: { id: string; source_group_id: string | null }): Group | null => {
  const ids = [g.id, g.source_group_id].filter(Boolean) as string[];
  const hits = all<Group>('groups').filter((x) => ids.includes(x.id) || (x.source_group_id != null && ids.includes(x.source_group_id)));
  return hits.find((x) => x.id === g.id) ?? hits[0] ?? null;
};

type PTxn = Payload['transactions'][number];
type PShare = Payload['shares'][number];

/** Match an incoming txn against local data within ONE target group. */
function matchTxn(t: PTxn, targetGroupId: string): Txn | null {
  const ids = [t.id, t.source_id].filter(Boolean) as string[];
  for (const id of ids) { const x = getTxn(id); if (x) return x; }
  return groupTxns(targetGroupId).find((x) => x.source_id != null && ids.includes(x.source_id)) ?? null;
}
const localShares = (t: Txn) => t.shr.map((s) => ({ person_id: s.personId, paid: s.paid, owed: s.owed }));
const loanMatch = (id: string) => get<Loan>('loans', id) ?? all<Loan>('loans').find((l) => l.source_id === id);

const txnSig = (t: { kind: string; amount: number; date: string; status: string; description: string }, shares: { person_id: string; paid: number; owed: number }[]) =>
  canonical({ k: t.kind, a: t.amount, d: t.date, s: t.status, x: t.description, sh: shares.map((s) => [s.person_id, s.paid, s.owed]).sort() });

function sharesByTxn(p: Payload) {
  const m = new Map<string, PShare[]>();
  for (const s of p.shares) (m.get(s.txn_id) ?? m.set(s.txn_id, []).get(s.txn_id)!).push(s);
  return m;
}

export function planImport(pkg: Package): ImportPlan {
  const p = pkg.payload;
  const byTxn = sharesByTxn(p);
  const names = new Map(p.people.map((x) => [x.id, x.name]));
  const local = listPeople();
  const self = getSelf();
  const prev = all<{ checksum: string; at: string }>('import_history').filter((h) => h.checksum === pkg.checksum).sort((x, y) => y.at.localeCompare(x.at)).map((h) => ({ at: h.at }))[0] ?? null;

  const groups: GroupPlan[] = p.groups.map((g) => {
    const txns = p.transactions.filter((t) => t.group_id === g.id);
    const active = txns.filter((t) => t.status === 'active');
    const bal: Record<string, number> = {};
    for (const t of active) for (const [pid, v] of Object.entries(netEffect(t.kind as TxnKind, (byTxn.get(t.id) ?? []).map((s) => ({ personId: s.person_id, paid: s.paid, owed: s.owed })))))
      bal[pid] = (bal[pid] ?? 0) + v;
    const existing = findGroupMatch(g);
    const merge = { newTxns: 0, duplicates: 0, conflicts: 0 };
    if (existing) {
      for (const t of txns) {
        const m = matchTxn(t, existing.id);
        if (!m) merge.newTxns++;
        else if (m.group_id === existing.id && txnSig(m, localShares(m)) === txnSig(t, byTxn.get(t.id) ?? [])) merge.duplicates++;
        else merge.conflicts++;
      }
    }
    const dates = txns.map((t) => t.date).sort();
    return {
      group: g, existing,
      sameNameGroups: all<Group>('groups').filter((x) => x.name.toLowerCase() === g.name.toLowerCase() && x.id !== (existing?.id ?? '')),
      members: p.members.filter((m) => m.group_id === g.id).map((m) => ({ id: m.person_id, name: names.get(m.person_id) ?? '?' })),
      txnCount: txns.length,
      totalExpenses: sum(active.map((t) => (t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0))),
      totalSettlements: sum(active.filter((t) => t.kind === 'settlement').map((t) => t.amount)),
      balances: Object.entries(bal).filter(([, v]) => v).map(([personId, balance]) => ({ personId, name: names.get(personId) ?? '?', balance })),
      dateRange: dates.length ? [dates[0], dates[dates.length - 1]] : null,
      merge,
    };
  });

  const people: PersonPlan[] = p.people.map((person) => {
    const existingSameId = local.find((l) => l.id === person.id) ?? null;
    const nameMatches = local.filter((l) => l.id !== person.id && l.name.trim().toLowerCase() === person.name.trim().toLowerCase());
    // Only auto-link where identity is certain: same record id, or restoring my own full backup (owner -> owner).
    const defaultLink = existingSameId ? existingSameId.id : pkg.scope === 'full' && person.is_self && self ? self.id : null;
    return { person, existingSameId, nameMatches, defaultLink };
  });

  let dupLoans = 0;
  for (const l of p.loans) if (loanMatch(l.id)) dupLoans++;
  const newPayments = p.loanPayments.filter((x) => !get('loan_payments', x.id)).length;

  return { pkg, previousImport: prev, groups, people, loans: { incoming: p.loans.length, newLoans: p.loans.length - dupLoans, duplicates: dupLoans, newPayments } };
}

export const defaultDecisions = (plan: ImportPlan): Decisions => ({
  groupModes: Object.fromEntries(plan.groups.map((g) => [g.group.id, g.existing ? 'merge' : 'new'])),
  personLinks: Object.fromEntries(plan.people.map((x) => [x.person.id, x.defaultLink])),
});

/* ======================= APPLY (atomic) ======================= */
export type ImportResult = { groups: { name: string; localId: string; mode: GroupMode }[]; txnsAdded: number; duplicatesSkipped: number; conflictsSkipped: number; peopleAdded: number; loansAdded: number; paymentsAdded: number };

export function applyImport(plan: ImportPlan, dec: Decisions): ImportResult {
  const { pkg } = plan;
  const p = pkg.payload;
  const byTxn = sharesByTxn(p);
  const ts = nowIso();
  const res: ImportResult = { groups: [], txnsAdded: 0, duplicatesSkipped: 0, conflictsSkipped: 0, peopleAdded: 0, loansAdded: 0, paymentsAdded: 0 };

  return tx(() => {
    // Which incoming people are needed: members of imported (non-skipped) groups, plus loan counterparties.
    const activeGroups = plan.groups.filter((g) => (dec.groupModes[g.group.id] ?? 'skip') !== 'skip');
    for (const g of activeGroups) {
      const mode = dec.groupModes[g.group.id];
      if (mode === 'new' && g.existing) throw new ImportError(`"${g.group.name}" already exists. Choose merge or copy.`);
      if (mode === 'merge' && !g.existing) throw new ImportError(`Nothing to merge "${g.group.name}" into.`);
    }
    const copyMode = activeGroups.some((g) => dec.groupModes[g.group.id] === 'copy');
    const needed = new Set<string>();
    for (const g of activeGroups) g.members.forEach((m) => needed.add(m.id));
    p.loans.forEach((l) => needed.add(l.person_id));

    const personMap = new Map<string, string>();
    for (const pp of plan.people) {
      if (!needed.has(pp.person.id)) continue;
      const link = dec.personLinks[pp.person.id];
      if (link) {
        if (!get('people', link)) throw new ImportError('Linked person no longer exists');
        personMap.set(pp.person.id, link);
        continue;
      }
      // Unlinked: always a separate identity. Keep the original id only when it is free locally and not a copy.
      const free = !get('people', pp.person.id);
      const localId = free && !copyMode ? pp.person.id : newId();
      put('people', { id: localId, name: pp.person.name, phone: pp.person.phone, notes: pp.person.notes, image_uri: null, is_self: 0, source_id: pp.person.id, created_at: pp.person.created_at, updated_at: ts });
      personMap.set(pp.person.id, localId);
      res.peopleAdded++;
    }
    const mapP = (id: string) => {
      const v = personMap.get(id);
      if (!v) throw new ImportError('Unresolved person reference');
      return v;
    };

    for (const g of activeGroups) {
      const mode = dec.groupModes[g.group.id];
      const src = g.group;
      let target: string;
      if (mode === 'merge') target = g.existing!.id;
      else {
        target = mode === 'copy' || get('groups', src.id) ? newId() : src.id;
        const name = mode === 'copy' ? `${src.name} (imported)`.slice(0, 60) : src.name;
        put('groups', { id: target, name, description: src.description, category: src.category, icon: src.icon, color: src.color, currency: src.currency, archived: src.archived,
          source_group_id: mode === 'copy' ? src.id : src.source_group_id, created_at: src.created_at, updated_at: ts, mem: [], interest: src.interest ?? null, round: src.round ?? null, hidden: src.hidden ?? null });
      }
      for (const m of g.members) addMember(target, mapP(m.id), ts);

      for (const t of p.transactions.filter((x) => x.group_id === src.id)) {
        const shares = byTxn.get(t.id) ?? [];
        if (mode === 'merge') {
          const m = matchTxn(t, target);
          if (m) {
            const same = m.group_id === target && txnSig(m, localShares(m)) ===
              txnSig(t, shares.map((s) => ({ ...s, person_id: mapP(s.person_id) })));
            if (same) res.duplicatesSkipped++; else res.conflictsSkipped++;
            continue;
          }
        }
        const idFree = !get('transactions', t.id);
        const localId = mode !== 'copy' && idFree ? t.id : newId();
        const sourceId = localId === t.id ? t.source_id : t.id;
        put('transactions', {
          id: localId, group_id: target, kind: t.kind, description: t.description, notes: t.notes, amount: t.amount, split_mode: t.split_mode,
          category: cleanCategory(t.category) ?? 'other', payment_method: t.payment_method, date: t.date, status: t.status, source_id: sourceId,
          fx: t.fx ?? null, fee: t.fee ?? null, created_at: t.created_at, updated_at: t.updated_at, shr: shares.map((s) => ({ personId: mapP(s.person_id), paid: s.paid, owed: s.owed, input: s.input })),
        });
        res.txnsAdded++;
      }
      for (const x of (p.exchanges ?? []).filter((e) => e.group_id === src.id)) if (!get('exchanges', x.id)) put('exchanges', { ...x, group_id: target, person_id: x.person_id ? mapP(x.person_id) : null });
      // Post-condition: the target group must still net to zero.
      const net = sum(groupTxns(target).filter((t) => t.status === 'active').flatMap((t) => t.shr.map((s) => signed(t.kind, s))));
      if (net !== 0) throw new ImportError('Imported balances do not add up. Nothing was imported.');
      res.groups.push({ name: src.name, localId: target, mode });
      put('import_history', { id: newId(), checksum: pkg.checksum, scope: pkg.scope, source_group_id: src.id, local_group_id: target, mode, summary: JSON.stringify({ added: res.txnsAdded }), at: ts });
    }

    // Personal ledger (full backups only).
    const loanMap = new Map<string, string>();
    for (const l of p.loans) {
      const ex = loanMatch(l.id);
      if (ex) { loanMap.set(l.id, ex.id); continue; }
      put('loans', { ...l, person_id: mapP(l.person_id), source_id: null });
      loanMap.set(l.id, l.id);
      res.loansAdded++;
    }
    for (const lp of p.loanPayments) {
      if (get('loan_payments', lp.id)) continue;
      const loanId = loanMap.get(lp.loan_id);
      if (!loanId || !get('loans', loanId)) throw new ImportError('A repayment refers to a missing record. Nothing was imported.');
      put('loan_payments', { ...lp, loan_id: loanId });
      res.paymentsAdded++;
    }
    for (const x of p.spends ?? []) if (!get('spends', x.id)) put('spends', { ...x, fx: x.fx ?? null });
    for (const x of p.things ?? []) if (!get('things', x.id)) put('things', { ...x, person_id: mapP(x.person_id), loan_id: x.loan_id ? loanMap.get(x.loan_id) ?? null : null });
    const paidBack = new Map<string, number>();
    for (const x of all<LoanPayment>('loan_payments')) if (x.kind !== 'interest') paidBack.set(x.loan_id, (paidBack.get(x.loan_id) ?? 0) + x.amount);
    const over = all<Loan>('loans').some((l) => l.amount < (paidBack.get(l.id) ?? 0));
    if (over) throw new ImportError('Imported repayments exceed a loan amount. Nothing was imported.');
    if (!activeGroups.length && p.loans.length)
      put('import_history', { id: newId(), checksum: pkg.checksum, scope: pkg.scope, source_group_id: null, local_group_id: null, mode: 'personal', summary: JSON.stringify(res), at: ts });
    return res;
  });
}

export function logExport(scope: string, groupId: string | null, format: string, fileName: string) {
  put('export_history', { id: newId(), scope, group_id: groupId, format, file_name: fileName, at: nowIso() });
}
