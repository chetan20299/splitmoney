import { all, get, put, del, tx, version, nextAuditId, count } from './store';
import { newId, nowIso, today, isYmd } from '../core/id';
import { Share, SplitMode, TxnKind, validateShares } from '../core/split';
import { sum, formatMoney } from '../core/money';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';
import { toCurrency } from '../services/rates';
import { Interest, accrue, interestError, daysBetween } from '../core/interest';

export class UserError extends Error {}

/* ---------------- types ---------------- */
export type Person = { id: string; name: string; phone: string | null; notes: string | null; image_uri: string | null; is_self: number; source_id?: string | null; created_at: string; updated_at: string };
export type Member = { person_id: string; joined_at: string };
export type Group = { id: string; name: string; description: string | null; category: string; icon: string; color: string; currency: string; archived: number; source_group_id: string | null; created_at: string; updated_at: string; mem: Member[]; interest?: Interest | null; round?: boolean | null; hidden?: 1 | null };
export type ShareRow = Share & { input: number | null };
/** Entered in another currency: the original amount (and fee) in that currency and the rate used: 1 currency = rate × the record's currency. */
export type Fx = { currency: string; amount: number; fee?: number; rate: number };
/** ATM / bank charge included in an expense's amount: split like the expense, or paid only by the payer. */
export type Fee = { amount: number; mode: 'split' | 'payer' };
export type Exchange = { id: string; group_id: string; date: string; from_cur: string; from_amt: number; to_cur: string; to_amt: number; person_id: string | null; location: string | null; note: string | null; created_at: string; updated_at: string };
/** A thing lent or borrowed. direction out: yours is with them; in: theirs is with you. loan_id: kept as security for that money record. */
export type Thing = { id: string; person_id: string; direction: 'out' | 'in'; name: string; qty: number | null; date: string; due_date: string | null; returned_on: string | null;
  value: number | null; loan_id: string | null; note: string | null; created_at: string; updated_at: string };
export type Spend = { id: string; date: string; amount: number; currency: string; category: string | null; method: string | null; note: string | null; fx?: Fx | null; created_at: string; updated_at: string };
export type Txn = { id: string; group_id: string; kind: TxnKind; description: string; notes: string | null; amount: number; split_mode: SplitMode; category: string | null; payment_method: string | null; date: string; status: 'active' | 'cancelled'; source_id: string | null; created_at: string; updated_at: string; shr: ShareRow[]; fx?: Fx | null; fee?: Fee | null };
export type Loan = { id: string; person_id: string; direction: 'out' | 'in'; type: LoanType; label: string | null; amount: number; date: string; due_date: string | null; description: string | null; notes: string | null; payment_method: string | null; source_id?: string | null; created_at: string; updated_at: string; interest?: Interest | null; fx?: Fx | null };
export type LoanType = 'lend' | 'borrow' | 'credit' | 'debit' | 'advance' | 'custom';
export type LoanPayment = { id: string; loan_id: string; kind: 'repayment' | 'refund' | 'adjustment' | 'interest' | 'writeoff'; amount: number; date: string; note: string | null; payment_method: string | null; created_at: string; fx?: Fx | null };
export type Attachment = { id: string; owner_type: 'transaction' | 'loan' | 'person'; owner_id: string; uri: string; created_at: string };

// Ids are stored on transactions: never rename or remove one (old records still use them). Add new ones freely.
export const CATEGORIES = [
  { id: 'food', name: 'Food' }, { id: 'drinks', name: 'Drinks' }, { id: 'groceries', name: 'Groceries' },
  { id: 'fuel', name: 'Fuel & Transport' }, { id: 'travel', name: 'Travel' }, { id: 'stay', name: 'Stay' },
  { id: 'rent', name: 'Rent' }, { id: 'bills', name: 'Bills & Utilities' }, { id: 'shopping', name: 'Shopping' },
  { id: 'fun', name: 'Entertainment' }, { id: 'health', name: 'Health' }, { id: 'other', name: 'Other' },
];
export const isCategory = (id: string | null | undefined) => !!id && CATEGORIES.some((c) => c.id === id);
/** Built-in id, or a custom name (any other text) shown as-is. */
export const categoryName = (id: string | null | undefined) => (id ? CATEGORIES.find((c) => c.id === id)?.name ?? id : '');
/** Normalises a category: built-in id, a typed name matching a built-in one, or a custom name (max 30 chars). */
export function cleanCategory(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return null;
  const k = CATEGORIES.find((c) => c.id === s || lc(c.name) === lc(s));
  return k ? k.id : s.slice(0, 30);
}
/** Custom categories already used, most used first. */
export function customCategories(): string[] {
  const n = new Map<string, number>();
  for (const t of [...all<Txn>('transactions').filter((x) => x.kind !== 'adjustment'), ...all<Spend>('spends')]) if (t.category && !isCategory(t.category)) n.set(t.category, (n.get(t.category) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/** How money moved. Stored as text, so older values ('Bank') and imported ones still show. */
export const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Online', 'Bank', 'Wallet', 'Cheque', 'Other'];

const nn = (s?: string | null) => (s && s.trim() ? s.trim() : null);
const lc = (s: string) => s.toLowerCase();
const noCase = (a: string, b: string) => (lc(a) < lc(b) ? -1 : lc(a) > lc(b) ? 1 : 0);
const byPerson = (a: Person, b: Person) => b.is_self - a.is_self || noCase(a.name, b.name);
const audit = (entity: string, id: string, action: string, snapshot?: unknown) =>
  put('audit_log', { id: nextAuditId(), entity, entity_id: id, action, snapshot: snapshot ? JSON.stringify(snapshot) : null, at: nowIso() });

/** A share's effect on its person's balance (+ = is owed money). Refunds reverse direction. */
export const signed = (kind: string, s: { paid: number; owed: number }) => (kind === 'refund' ? s.owed - s.paid : s.paid - s.owed);
const spentOf = (t: Txn) => (t.kind === 'expense' ? t.amount : t.kind === 'refund' ? -t.amount : 0);

/* ---------------- derived indexes (rebuilt lazily after any write) ---------------- */
type Index = {
  v: number;
  txnsByGroup: Map<string, Txn[]>;
  bal: Map<string, Map<string, number>>; // group -> person -> balance (active txns only)
  payments: Map<string, LoanPayment[]>;
  repaid: Map<string, number>; // principal paid back (interest payments excluded)
  interestPaid: Map<string, number>;
  history?: { day: string; rows: (HistoryRow & { created_at: string })[] };
};
let ix: Index | null = null;
function idx(): Index {
  if (ix && ix.v === version()) return ix;
  const txnsByGroup = new Map<string, Txn[]>(), bal = new Map<string, Map<string, number>>();
  for (const t of all<Txn>('transactions')) {
    (txnsByGroup.get(t.group_id) ?? txnsByGroup.set(t.group_id, []).get(t.group_id)!).push(t);
    if (t.status !== 'active') continue;
    const g = bal.get(t.group_id) ?? bal.set(t.group_id, new Map()).get(t.group_id)!;
    for (const s of t.shr) g.set(s.personId, (g.get(s.personId) ?? 0) + signed(t.kind, s));
  }
  const payments = new Map<string, LoanPayment[]>(), repaid = new Map<string, number>(), interestPaid = new Map<string, number>();
  for (const p of all<LoanPayment>('loan_payments')) {
    (payments.get(p.loan_id) ?? payments.set(p.loan_id, []).get(p.loan_id)!).push(p);
    const m = p.kind === 'interest' ? interestPaid : repaid;
    m.set(p.loan_id, (m.get(p.loan_id) ?? 0) + p.amount);
  }
  return (ix = { v: version(), txnsByGroup, bal, payments, repaid, interestPaid });
}
export const groupTxns = (groupId: string) => idx().txnsByGroup.get(groupId) ?? [];

/* ---------------- settings ---------------- */
export const getSetting = (k: string): string | null => get<{ value: string }>('settings', k)?.value ?? null;
export const setSetting = (k: string, v: string) => put('settings', { key: k, value: v });

/* ---------------- people ---------------- */
export const listPeople = () => all<Person>('people').sort(byPerson);
export const getPerson = (id: string) => get<Person>('people', id);
export const getSelf = () => all<Person>('people').find((p) => p.is_self);

export function savePerson(p: { id?: string; name: string; phone?: string | null; notes?: string | null; image_uri?: string | null; is_self?: boolean }): string {
  const name = p.name.trim();
  if (!name) throw new UserError('Name is required');
  if (name.length > 80) throw new UserError('Name is too long');
  const phone = nn(p.phone);
  if (phone && !/^\+?[\d\s-]{6,20}$/.test(phone)) throw new UserError('Enter a valid mobile number');
  const t = nowIso();
  const ex = p.id ? getPerson(p.id) : undefined;
  if (ex) {
    put('people', { ...ex, name, phone, notes: nn(p.notes), image_uri: p.image_uri ?? null, updated_at: t });
    return ex.id;
  }
  if (p.is_self && getSelf()) throw new Error('Profile already exists');
  const id = p.id ?? newId();
  put('people', { id, name, phone, notes: nn(p.notes), image_uri: p.image_uri ?? null, is_self: p.is_self ? 1 : 0, source_id: null, created_at: t, updated_at: t });
  return id;
}

export function deletePerson(id: string) {
  const p = getPerson(id);
  if (!p) return;
  if (p.is_self) throw new UserError('You cannot delete your own profile');
  const used = all<Txn>('transactions').filter((t) => t.shr.some((s) => s.personId === id)).length + all<Loan>('loans').filter((l) => l.person_id === id).length + all<Thing>('things').filter((x) => x.person_id === id).length;
  if (used) throw new UserError(`${p.name} has ${used} transaction record(s). Delete or reassign those first.`);
  tx(() => {
    for (const g of all<Group>('groups')) if (g.mem.some((m) => m.person_id === id)) put('groups', { ...g, mem: g.mem.filter((m) => m.person_id !== id) });
    del('people', id);
    audit('person', id, 'delete', p);
  });
}

/* ---------------- groups ---------------- */
export type GroupSummary = Omit<Group, 'mem'> & { member_names: string | null; members: number; total_spent: number; my_balance: number; unsettled: number; last_activity: string | null };

/** Hidden groups: kept out of every list, total, timeline and reminder; they show only in Groups › Hidden and inside the group. */
export const hiddenGroupIds = () => new Set(all<Group>('groups').filter((g) => g.hidden).map((g) => g.id));
export function setGroupHidden(id: string, on: boolean) {
  const g = getGroup(id);
  if (!g) return;
  tx(() => put('groups', { ...g, hidden: on ? 1 : null, updated_at: nowIso() }));
}

/** limit -1 = all. hidden: the hidden groups (archived or not) instead of the visible ones. */
export function listGroups(archived = false, limit = -1, hidden = false): GroupSummary[] {
  const self = getSelf()?.id ?? '';
  const { bal } = idx();
  const out = all<Group>('groups').filter((g) => (hidden ? !!g.hidden : !g.hidden && g.archived === (archived ? 1 : 0))).map((g) => {
    const txns = groupTxns(g.id), b = bal.get(g.id);
    const names = g.mem.map((m) => getPerson(m.person_id)?.name).filter(Boolean);
    let last: string | null = null;
    for (const t of txns) if (!last || t.date > last) last = t.date;
    const { mem, ...rest } = g;
    return {
      ...rest, members: mem.length, member_names: names.length ? names.join('|') : null,
      total_spent: sum(txns.filter((t) => t.status === 'active').map(spentOf)),
      my_balance: b?.get(self) ?? 0,
      unsettled: b ? [...b.values()].filter((v) => v !== 0).length : 0,
      last_activity: last,
    };
  }).sort((a, b) => (b.last_activity ?? b.created_at).localeCompare(a.last_activity ?? a.created_at));
  return limit < 0 ? out : out.slice(0, limit);
}

export const getGroup = (id: string) => get<Group>('groups', id);
export const groupMembers = (id: string) =>
  (getGroup(id)?.mem ?? []).map((m) => getPerson(m.person_id)).filter((p): p is Person => !!p).sort(byPerson);

export function saveGroup(g: { id?: string; name: string; description?: string | null; category: string; icon: string; color: string; currency: string; memberIds: string[]; interest?: Interest | null; round?: boolean | null }): string {
  const name = g.name.trim();
  if (!name) throw new UserError('Group name is required');
  if (name.length > 60) throw new UserError('Group name is too long');
  if (!/^#[0-9A-Fa-f]{6}$/.test(g.color)) throw new UserError('Invalid colour');
  if (g.memberIds.length < 1) throw new UserError('Add at least one member');
  const ie = g.interest && interestError(g.interest);
  if (ie) throw new UserError(ie);
  const t = nowIso();
  return tx(() => {
    const ex = g.id ? getGroup(g.id) : undefined;
    const fields = { name, description: nn(g.description), category: g.category, icon: g.icon, color: g.color, currency: g.currency, updated_at: t,
      interest: g.interest === undefined ? ex?.interest ?? null : g.interest, round: g.round === undefined ? ex?.round ?? null : g.round };
    if (ex) {
      put('groups', { ...ex, ...fields });
      const current = new Set(ex.mem.map((m) => m.person_id));
      for (const pid of current) if (!g.memberIds.includes(pid)) removeMember(ex.id, pid);
      for (const pid of g.memberIds) if (!current.has(pid)) addMember(ex.id, pid);
      return ex.id;
    }
    const id = g.id ?? newId();
    put('groups', { id, ...fields, archived: 0, source_group_id: null, created_at: t, mem: [], hidden: null });
    for (const pid of g.memberIds) addMember(id, pid);
    return id;
  });
}

/** Adds if not already a member. */
export function addMember(groupId: string, personId: string, joinedAt = nowIso()) {
  const g = getGroup(groupId);
  if (!g) throw new UserError('Group not found');
  if (!getPerson(personId)) throw new UserError('Person not found');
  if (!g.mem.some((m) => m.person_id === personId)) put('groups', { ...g, mem: [...g.mem, { person_id: personId, joined_at: joinedAt }] });
}

export function removeMember(groupId: string, personId: string) {
  const n = groupTxns(groupId).filter((t) => t.shr.some((s) => s.personId === personId)).length;
  if (n) throw new UserError(`${getPerson(personId)?.name ?? 'This member'} is part of ${n} transaction(s) in this group and cannot be removed.`);
  const g = getGroup(groupId);
  if (g) put('groups', { ...g, mem: g.mem.filter((m) => m.person_id !== personId) });
}

export function setGroupArchived(id: string, archived: boolean) {
  const g = getGroup(id);
  if (g) put('groups', { ...g, archived: archived ? 1 : 0, updated_at: nowIso() });
}

export function deleteGroup(id: string) {
  const g = getGroup(id);
  if (!g) return;
  tx(() => {
    for (const t of groupTxns(id)) deleteTxnRow(t.id);
    for (const x of listExchanges(id)) del('exchanges', x.id);
    del('groups', id);
    audit('group', id, 'delete', g);
  });
}

/** Net balance per member (+ = is owed money). Always sums to zero. */
export function groupBalances(groupId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of groupMembers(groupId)) out[m.id] = 0;
  for (const [pid, v] of idx().bal.get(groupId) ?? []) out[pid] = v;
  return out;
}

export function groupStats(groupId: string) {
  const ts = groupTxns(groupId).filter((t) => t.status === 'active');
  const dates = ts.map((t) => t.date).sort();
  return {
    spent: sum(ts.map(spentOf)), settled: sum(ts.filter((t) => t.kind === 'settlement').map((t) => t.amount)),
    count: ts.length, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null,
  };
}

/** Per member: total paid, total share (consumption). */
export function groupContributions(groupId: string) {
  const m = new Map<string, { person_id: string; paid: number; share: number }>();
  for (const t of groupTxns(groupId)) {
    if (t.status !== 'active') continue;
    const k = t.kind === 'expense' ? 1 : t.kind === 'refund' ? -1 : 0;
    for (const s of t.shr) {
      const r = m.get(s.personId) ?? m.set(s.personId, { person_id: s.personId, paid: 0, share: 0 }).get(s.personId)!;
      r.paid += k * s.paid; r.share += k * s.owed;
    }
  }
  return [...m.values()].sort((a, b) => (a.person_id < b.person_id ? -1 : 1));
}

/** The day a group started: when it was created, or its earliest entry if that is older (imported groups). */
export function groupStart(groupId: string): string {
  const g = getGroup(groupId);
  const first = groupStats(groupId).first, made = g?.created_at.slice(0, 10) ?? today();
  return first && first < made ? first : made;
}
/** Days since the group started, up to `day` (today, or the day a report is made). */
export const groupDays = (groupId: string, day = today()) => Math.max(0, daysBetween(groupStart(groupId), day));

export const isInterestTxn = (t: { kind: string; category: string | null }) => t.kind === 'adjustment' && t.category === 'interest';

/**
 * Unpaid interest per member who owes the group (group interest on). Each day a member owes money, interest
 * builds on what they owe; interest already charged (when settling) is taken off.
 */
export function groupInterest(groupId: string, day = today()): Record<string, number> {
  const g = getGroup(groupId);
  if (!g?.interest) return {};
  const ev = new Map<string, { date: string; delta: number }[]>(), charged = new Map<string, number>();
  for (const t of groupTxns(groupId)) {
    if (t.status !== 'active') continue;
    for (const s of t.shr) {
      (ev.get(s.personId) ?? ev.set(s.personId, []).get(s.personId)!).push({ date: t.date, delta: -signed(t.kind, s) }); // + = owes more
      if (isInterestTxn(t)) charged.set(s.personId, (charged.get(s.personId) ?? 0) + s.owed);
    }
  }
  const out: Record<string, number> = {};
  for (const [pid, e] of ev) {
    const v = accrue(e, g.interest, day) - (charged.get(pid) ?? 0);
    if (v > 0) out[pid] = v;
  }
  return out;
}

/** Settle with interest: records the interest (from owes it to to) and one payment covering both, all or nothing. */
export function settleWithInterest(p: { id?: string; groupId: string; from: string; to: string; amount: number; interest: number; date: string; paymentMethod?: string | null; notes?: string | null; fx?: Fx | null }) {
  if (!Number.isInteger(p.interest) || p.interest <= 0) return recordSettlement(p);
  const names = [getPerson(p.from)?.name, getPerson(p.to)?.name];
  return tx(() => {
    saveTxn({ id: p.id ? p.id + 'i' : undefined, groupId: p.groupId, kind: 'adjustment', description: `Interest · ${names[0]} → ${names[1]}`, amount: p.interest, splitMode: 'exact', category: 'interest', date: p.date,
      shares: [{ personId: p.to, paid: p.interest, owed: 0 }, { personId: p.from, paid: 0, owed: p.interest }] }, { isNew: true });
    return recordSettlement({ ...p, amount: p.amount + p.interest, fx: null }); // with interest added the original-currency amount no longer matches
  });
}

/* ---------------- transactions ---------------- */
export type TxnInput = {
  id?: string; groupId: string; kind: TxnKind; description: string; notes?: string | null; amount: number; splitMode: SplitMode;
  category?: string | null; paymentMethod?: string | null; date: string; shares: (Share & { input?: number | null })[]; fx?: Fx | null; fee?: Fee | null;
};

/** Insert or update a group transaction atomically. Passing a pre-generated id makes it idempotent (double-tap safe). */
export function saveTxn(t: TxnInput, opts: { isNew: boolean }): string {
  const description = t.description.trim();
  if (!description) throw new UserError('Add a description');
  if (description.length > 120) throw new UserError('Description is too long');
  if (!isYmd(t.date)) throw new UserError('Invalid date');
  const err = validateShares(t.kind, t.amount, t.shares);
  if (err) throw new UserError(err);
  const category = cleanCategory(t.category);
  fxCheck(t.fx);
  if (t.fee && (!Number.isInteger(t.fee.amount) || t.fee.amount <= 0 || t.fee.amount >= t.amount)) throw new UserError('Check the ATM / bank charges');
  const g = getGroup(t.groupId);
  if (!g) throw new UserError('Group not found');
  const members = new Set(g.mem.map((m) => m.person_id));
  if (t.shares.some((s) => !members.has(s.personId))) throw new UserError('Everyone involved must be a member of this group');
  const ts = nowIso();
  const id = t.id ?? newId();
  const shr = t.shares.map((s) => ({ personId: s.personId, paid: s.paid, owed: s.owed, input: s.input ?? null }));
  return tx(() => {
    const existing = getTxn(id);
    if (existing && opts.isNew) return id; // duplicate submit: already saved
    const fields = { kind: t.kind, description, notes: nn(t.notes), amount: t.amount, split_mode: t.splitMode, category, payment_method: nn(t.paymentMethod), date: t.date, updated_at: ts, shr, fx: t.fx ?? null, fee: t.fee ?? null };
    if (existing) {
      if (existing.group_id !== t.groupId) throw new UserError('A transaction cannot move between groups');
      audit('transaction', id, 'update', existing);
      put('transactions', { ...existing, ...fields });
    } else {
      put('transactions', { id, group_id: t.groupId, ...fields, status: 'active', source_id: null, created_at: ts });
    }
    put('groups', { ...getGroup(t.groupId)!, updated_at: ts });
    return id;
  });
}

function fxCheck(fx?: Fx | null) {
  if (fx && (!/^[A-Z]{3}$/.test(fx.currency) || !Number.isInteger(fx.amount) || fx.amount <= 0 || !(fx.rate > 0) || !isFinite(fx.rate))) throw new UserError('Check the amount and exchange rate');
}
/** "VND 500,000 @ 0.003564" for an entry made in another currency (code, not symbol: PDF fonts lack most symbols). */
export const fxLabel = (fx?: Fx | null) => (fx ? `${fx.currency} ${((fx.amount + (fx.fee ?? 0)) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} @ ${+fx.rate.toPrecision(4)}` : null);

export const getTxn = (id: string) => get<Txn>('transactions', id);
export const getShares = (id: string): ShareRow[] => (getTxn(id)?.shr ?? []).map((s) => ({ ...s }));

export function setTxnStatus(id: string, status: 'active' | 'cancelled') {
  const t = getTxn(id);
  if (!t) return;
  tx(() => {
    put('transactions', { ...t, status, updated_at: nowIso() });
    audit('transaction', id, status === 'cancelled' ? 'cancel' : 'restore');
  });
}

function deleteTxnRow(id: string) {
  del('transactions', id);
  for (const a of attachmentsOf('transaction', id)) del('attachments', a.id);
}

export function deleteTxn(id: string) {
  const t = getTxn(id);
  if (!t) return;
  tx(() => {
    audit('transaction', id, 'delete', t);
    deleteTxnRow(id);
  });
}

export function recordSettlement(p: { id?: string; groupId: string; from: string; to: string; amount: number; date: string; paymentMethod?: string | null; notes?: string | null; fx?: Fx | null }) {
  const names = [getPerson(p.from)?.name, getPerson(p.to)?.name];
  return saveTxn({
    id: p.id, groupId: p.groupId, kind: 'settlement', description: `${names[0]} paid ${names[1]}`, notes: p.notes, amount: p.amount,
    splitMode: 'exact', paymentMethod: p.paymentMethod, date: p.date, fx: p.fx,
    shares: [{ personId: p.from, paid: p.amount, owed: 0 }, { personId: p.to, paid: 0, owed: p.amount }],
  }, { isNew: true });
}

/* ---------------- attachments ---------------- */
export const attachmentsOf = (ownerType: Attachment['owner_type'], ownerId: string) =>
  all<Attachment>('attachments').filter((a) => a.owner_type === ownerType && a.owner_id === ownerId);
export const addAttachment = (ownerType: Attachment['owner_type'], ownerId: string, uri: string) =>
  put('attachments', { id: newId(), owner_type: ownerType, owner_id: ownerId, uri, created_at: nowIso() });
export const deleteAttachment = (id: string) => del('attachments', id);

/* ---------------- loans (personal ledger) ---------------- */
/** written_off: part marked non-returnable (closes the record, but was never paid back). */
export type LoanSummary = Loan & { person_name: string; repaid: number; outstanding: number; overdue: number; interest_due: number; days: number; written_off: number };
export const DIRECTION: Record<LoanType, 'out' | 'in'> = { lend: 'out', advance: 'out', debit: 'out', borrow: 'in', credit: 'in', custom: 'out' };

function summarize(l: Loan, day = today()): LoanSummary | undefined {
  const p = getPerson(l.person_id);
  if (!p) return undefined;
  const i = idx(), repaid = i.repaid.get(l.id) ?? 0, pays = (i.payments.get(l.id) ?? []).filter((x) => x.kind !== 'interest');
  const events = [{ date: l.date, delta: l.amount }, ...pays.map((x) => ({ date: x.date, delta: -x.amount }))];
  const written_off = sum(pays.filter((x) => x.kind === 'writeoff').map((x) => x.amount));
  // Marked non-returnable: interest is let go too.
  const interest_due = l.interest && !(written_off && repaid >= l.amount) ? Math.max(0, accrue(events, l.interest, day) - (i.interestPaid.get(l.id) ?? 0)) : 0;
  // Days open: until today while money is still due, else until the last repayment.
  const end = repaid < l.amount ? day : pays.reduce((d, x) => (x.date > d ? x.date : d), l.date);
  return { ...l, person_name: p.name, repaid, outstanding: l.amount - repaid, overdue: l.due_date && l.due_date < day && l.amount > repaid ? 1 : 0, interest_due, days: Math.max(0, daysBetween(l.date, end)), written_off };
}

export function listLoans(f: { personId?: string; direction?: 'out' | 'in' } = {}): LoanSummary[] {
  const day = today();
  return all<Loan>('loans')
    .filter((l) => (!f.personId || l.person_id === f.personId) && (!f.direction || l.direction === f.direction))
    .map((l) => summarize(l, day)).filter((l): l is LoanSummary => !!l)
    .sort((a, b) => Number(a.outstanding === 0) - Number(b.outstanding === 0) || b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}
export const getLoan = (id: string) => { const l = get<Loan>('loans', id); return l && summarize(l); };
export const loanPayments = (loanId: string) =>
  [...(idx().payments.get(loanId) ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
export const loanOfPayment = (paymentId: string) => get<LoanPayment>('loan_payments', paymentId)?.loan_id ?? '';

export function saveLoan(l: { id?: string; personId: string; type: LoanType; direction?: 'out' | 'in'; label?: string | null; amount: number; date: string; dueDate?: string | null; description?: string | null; notes?: string | null; paymentMethod?: string | null; interest?: Interest | null; fx?: Fx | null }, opts: { isNew: boolean }): string {
  if (!Number.isInteger(l.amount) || l.amount <= 0) throw new UserError('Amount must be greater than zero');
  if (!isYmd(l.date)) throw new UserError('Invalid date');
  if (l.dueDate && (!isYmd(l.dueDate) || l.dueDate < l.date)) throw new UserError('Due date must be on or after the start date');
  if (!getPerson(l.personId)) throw new UserError('Select a person');
  if (getPerson(l.personId)!.is_self) throw new UserError('Choose someone other than yourself');
  const ie = l.interest && interestError(l.interest);
  if (ie) throw new UserError(ie);
  fxCheck(l.fx);
  const direction = l.direction ?? DIRECTION[l.type];
  const ts = nowIso();
  const id = l.id ?? newId();
  return tx(() => {
    const ex = getLoan(id);
    if (ex && opts.isNew) return id;
    const fields = { person_id: l.personId, direction, type: l.type, label: nn(l.label), amount: l.amount, date: l.date, due_date: nn(l.dueDate), description: nn(l.description), notes: nn(l.notes), payment_method: nn(l.paymentMethod), updated_at: ts,
      interest: l.interest === undefined ? ex?.interest ?? null : l.interest, fx: l.fx === undefined ? ex?.fx ?? null : l.fx };
    if (ex) {
      if (l.amount < ex.repaid) throw new UserError('Amount cannot be less than what has already been repaid');
      audit('loan', id, 'update', ex);
      put('loans', { ...get<Loan>('loans', id)!, ...fields });
    } else {
      put('loans', { id, ...fields, source_id: null, created_at: ts });
    }
    return id;
  });
}

export function deleteLoan(id: string) {
  const l = getLoan(id);
  if (!l) return;
  tx(() => {
    const payments = loanPayments(id);
    audit('loan', id, 'delete', { ...l, payments });
    del('loans', id);
    for (const p of payments) del('loan_payments', p.id);
    for (const x of thingsOfLoan(id)) put('things', { ...x, loan_id: null, updated_at: nowIso() }); // the thing itself is still lent
  });
}

export function addLoanPayment(p: { id?: string; loanId: string; kind?: LoanPayment['kind']; amount: number; date: string; note?: string | null; paymentMethod?: string | null; fx?: Fx | null }): string {
  if (!Number.isInteger(p.amount) || p.amount <= 0) throw new UserError('Amount must be greater than zero');
  if (!isYmd(p.date)) throw new UserError('Invalid date');
  const id = p.id ?? newId();
  return tx(() => {
    if (get('loan_payments', id)) return id; // duplicate submit
    const l = getLoan(p.loanId);
    if (!l) throw new UserError('Record not found');
    // A repayment pays the interest due first, then the amount itself.
    const kind = p.kind ?? 'repayment', toInterest = kind === 'repayment' ? Math.min(p.amount, l.interest_due) : kind === 'interest' ? p.amount : 0;
    if (kind === 'interest' && p.amount > l.interest_due) throw new UserError('That is more than the interest due');
    if (p.amount - toInterest > l.outstanding) throw new UserError(l.interest_due ? 'That is more than the amount plus interest due' : 'Repayment is more than the outstanding amount');
    fxCheck(p.fx);
    const row = { loan_id: p.loanId, date: p.date, note: nn(p.note), payment_method: nn(p.paymentMethod), created_at: nowIso(), fx: p.fx ?? null };
    if (toInterest) put('loan_payments', { ...row, id: toInterest === p.amount ? id : id + 'i', kind: 'interest', amount: toInterest });
    if (p.amount > toInterest) put('loan_payments', { ...row, id, kind, amount: p.amount - toInterest });
    return id;
  });
}

/** Mark what is still due as non-returnable: you will not get it back (gave) / the lender let it go (borrowed). Undo by deleting the entry. */
export function markNonReturnable(loanId: string, date = today(), note?: string | null): string {
  const l = getLoan(loanId);
  if (!l) throw new UserError('Record not found');
  if (l.outstanding <= 0) throw new UserError('Nothing is left to mark');
  return addLoanPayment({ loanId, kind: 'writeoff', amount: l.outstanding, date: date < l.date ? l.date : date, note: note ?? null });
}

export function deleteLoanPayment(id: string) {
  const r = get<LoanPayment>('loan_payments', id);
  if (!r) return;
  tx(() => {
    audit('loan_payment', id, 'delete', r);
    del('loan_payments', id);
  });
}

export function personalTotals(personId?: string) {
  const ls = listLoans({ personId });
  const out = ls.filter((l) => l.direction === 'out'), inn = ls.filter((l) => l.direction === 'in');
  return {
    lent: sum(out.map((l) => l.amount)),
    borrowed: sum(inn.map((l) => l.amount)),
    received: sum(out.map((l) => l.repaid - l.written_off)),
    paid: sum(inn.map((l) => l.repaid - l.written_off)),
    writtenOffOut: sum(out.map((l) => l.written_off)), // you gave it, it will not come back
    writtenOffIn: sum(inn.map((l) => l.written_off)), // you borrowed it, the lender let it go
    receivable: sum(out.map((l) => l.outstanding)),
    payable: sum(inn.map((l) => l.outstanding)),
    overdue: sum(ls.filter((l) => l.overdue).map((l) => l.outstanding)),
    overdueCount: ls.filter((l) => l.overdue).length,
    settledCount: ls.filter((l) => l.outstanding === 0).length,
    openCount: ls.filter((l) => l.outstanding > 0).length,
  };
}

/* ---------------- people summaries ---------------- */
export function personGroupBalances(personId: string) {
  const { bal } = idx();
  return all<Group>('groups').filter((g) => !g.hidden && g.mem.some((m) => m.person_id === personId))
    .map((g) => ({ group_id: g.id, name: g.name, color: g.color, icon: g.icon, currency: g.currency, balance: bal.get(g.id)?.get(personId) ?? 0 }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function listPeopleWithBalances(q = '', limit = -1) {
  const { bal, repaid } = idx();
  const needle = lc(q.trim());
  const groups = all<Group>('groups').filter((g) => !g.hidden), loans = all<Loan>('loans');
  const out = listPeople().filter((p) => lc(p.name).includes(needle)).map((p) => ({
    ...p,
    group_balance: sum(groups.map((g) => bal.get(g.id)?.get(p.id) ?? 0)),
    loan_balance: sum(loans.filter((l) => l.person_id === p.id).map((l) => (l.direction === 'out' ? 1 : -1) * (l.amount - (repaid.get(l.id) ?? 0)))),
    groups: groups.filter((g) => g.mem.some((m) => m.person_id === p.id)).length,
  }));
  return limit < 0 ? out : out.slice(0, limit);
}

/* ---------------- dashboard ---------------- */
/** Groups can use different currencies: totals are shown in your default currency at today's saved rate. */
export function dashboard(home = getSetting('currency') ?? 'INR') {
  const self = getSelf();
  const groups = listGroups(false);
  // ponytail: no saved rate yet (first launch offline) → the amount is added as-is; corrected after the first rate download.
  const inHome = (v: number, cur: string) => (cur === home ? v : toCurrency(v, cur, home) ?? v);
  const groupReceivable = sum(groups.filter((g) => g.my_balance > 0).map((g) => inHome(g.my_balance, g.currency)));
  const groupPayable = 0 - sum(groups.filter((g) => g.my_balance < 0).map((g) => inHome(g.my_balance, g.currency))); // 0 - x: never -0
  const personal = personalTotals();
  const cur = new Map(all<Group>('groups').map((g) => [g.id, g.currency]));
  const hid = hiddenGroupIds();
  const totalExpenses = sum(all<Txn>('transactions').filter((t) => t.status === 'active' && !hid.has(t.group_id)).map((t) => inHome(spentOf(t), cur.get(t.group_id) ?? home)));
  const people = count('people') - (self ? 1 : 0);
  return {
    self, groups, personal, totalExpenses, people,
    receivable: groupReceivable + personal.receivable,
    payable: groupPayable + personal.payable,
    groupReceivable, groupPayable,
    pendingGroups: groups.filter((g) => g.unsettled > 0),
  };
}

/** Distinct months (YYYY-MM) with any activity, newest first, at most 36. */
export function activeMonths(): string[] {
  const s = new Set<string>();
  for (const t of [...all<Txn>('transactions'), ...all<Loan>('loans'), ...all<LoanPayment>('loan_payments')]) s.add(t.date.slice(0, 7));
  return [...s].sort().reverse().slice(0, 36);
}

/* ---------------- unified history ---------------- */
export type HistoryRow = {
  src: 'txn' | 'loan' | 'payment'; id: string; type: string; description: string; amount: number; date: string;
  status: 'settled' | 'pending' | 'cancelled' | 'overdue'; ctx: string; group_id: string | null; person_id: string | null;
  color: string | null; my_net: number; direction: string | null; currency: string | null;
  category: string | null; method: string | null; orig?: string | null; // orig: amount as entered in another currency
  paid_cur?: string | null; // currency it was actually paid in (group currency when not converted)
};
export type HistoryFilter = {
  groupId?: string; personId?: string; from?: string; to?: string; min?: number; max?: number;
  types?: string[]; status?: 'settled' | 'pending'; source?: 'group' | 'personal'; direction?: 'out' | 'in'; q?: string;
  categories?: string[]; methods?: string[]; currencies?: string[]; // currencies: paid-in currency
};

/** Every timeline row, newest first. Cached until the next write (or the day changes: overdue status). */
function historyRows() {
  const i = idx(), day = today();
  if (i.history?.day === day) return i.history.rows;
  const self = getSelf()?.id ?? '';
  const rows: (HistoryRow & { created_at: string })[] = [];
  for (const t of all<Txn>('transactions')) {
    const g = getGroup(t.group_id);
    if (!g) continue;
    const pending = [...(i.bal.get(g.id)?.values() ?? [])].some((v) => v !== 0);
    rows.push({
      src: 'txn', id: t.id, type: t.kind, description: t.description, amount: t.amount, date: t.date, created_at: t.created_at,
      status: t.status === 'cancelled' ? 'cancelled' : t.kind === 'settlement' ? 'settled' : pending ? 'pending' : 'settled',
      ctx: g.name, group_id: t.group_id, person_id: null, color: g.color,
      my_net: sum(t.shr.filter((s) => s.personId === self).map((s) => signed(t.kind, s))), direction: null, currency: g.currency,
      category: t.kind === 'settlement' ? null : t.category, method: t.payment_method, orig: t.fx ? formatMoney(t.fx.amount + (t.fx.fee ?? 0), t.fx.currency) : null, paid_cur: t.fx?.currency ?? g.currency,
    });
  }
  const loans = new Map<string, Loan>();
  for (const l of all<Loan>('loans')) {
    const p = getPerson(l.person_id);
    if (!p) continue;
    loans.set(l.id, l);
    const out = l.direction === 'out';
    rows.push({
      src: 'loan', id: l.id, type: l.type, description: l.description ?? (out ? 'Given to ' : 'Received from ') + p.name, amount: l.amount, date: l.date, created_at: l.created_at,
      status: l.amount <= (i.repaid.get(l.id) ?? 0) ? 'settled' : l.due_date && l.due_date < day ? 'overdue' : 'pending',
      ctx: p.name, group_id: null, person_id: l.person_id, color: null, my_net: out ? l.amount : -l.amount, direction: l.direction, currency: null,
      category: null, method: l.payment_method, orig: l.fx ? formatMoney(l.fx.amount, l.fx.currency) : null,
    });
  }
  for (const lp of all<LoanPayment>('loan_payments')) {
    const l = loans.get(lp.loan_id), p = l && getPerson(l.person_id);
    if (!l || !p) continue;
    const out = l.direction === 'out';
    rows.push({
      src: 'payment', id: lp.id, type: lp.kind, description: (lp.kind === 'interest' ? (out ? 'Interest from ' : 'Interest to ') : lp.kind === 'writeoff' ? (out ? 'Non-returnable · ' : 'Let go by ') : out ? 'Repayment from ' : 'Repayment to ') + p.name, amount: lp.amount, date: lp.date, created_at: lp.created_at,
      status: 'settled', ctx: p.name, group_id: null, person_id: l.person_id, color: null, my_net: out ? -lp.amount : lp.amount, direction: l.direction, currency: null,
      category: null, method: lp.payment_method,
    });
  }
  const key = new Map(rows.map((r) => [r, r.date + r.created_at]));
  rows.sort((x, y) => { const a = key.get(x)!, b = key.get(y)!; return a < b ? 1 : a > b ? -1 : 0; });
  i.history = { day, rows };
  return rows;
}

/** Unified, filtered, paged timeline across group transactions, personal records and repayments. */
export function listHistory(f: HistoryFilter = {}, limit = 50, offset = 0): HistoryRow[] {
  const q = f.q?.trim() ? lc(f.q.trim()) : null;
  const types = f.types?.length ? new Set(f.types) : null;
  const cats = f.categories?.length ? new Set(f.categories) : null;
  const methods = f.methods?.length ? new Set(f.methods) : null;
  const curs = f.currencies?.length ? new Set(f.currencies) : null;
  const hid = hiddenGroupIds();
  const ok = (r: HistoryRow) => {
    if (r.src === 'txn' ? f.source === 'personal' || f.direction : f.source === 'group' || f.groupId) return false;
    if (r.group_id && hid.has(r.group_id) && f.groupId !== r.group_id) return false; // hidden groups: only inside the group
    if (f.groupId && r.group_id !== f.groupId) return false;
    if (f.personId && (r.src === 'txn' ? !getTxn(r.id)?.shr.some((s) => s.personId === f.personId) : r.person_id !== f.personId)) return false;
    if (f.from && r.date < f.from) return false;
    if (f.to && r.date > f.to) return false;
    if (f.min != null && r.amount < f.min) return false;
    if (f.max != null && r.amount > f.max) return false;
    if (types && !types.has(r.type)) return false;
    if (cats && !cats.has(r.category ?? '')) return false;
    if (methods && !methods.has(r.method ?? '')) return false;
    if (curs && !curs.has(r.paid_cur ?? r.currency ?? '')) return false;
    if (f.status === 'settled' && r.status !== 'settled') return false;
    if (f.status === 'pending' && r.status !== 'pending' && r.status !== 'overdue') return false;
    if (f.direction && r.direction !== f.direction) return false;
    if (q && !lc(r.description).includes(q) && !lc(r.ctx).includes(q)) return false;
    return true;
  };
  const out: HistoryRow[] = [];
  let skip = offset;
  for (const r of historyRows()) {
    if (!ok(r)) continue;
    if (skip) { skip--; continue; }
    out.push({ ...r });
    if (out.length >= limit) break;
  }
  return out;
}

/** Integrity check: every group's balances must net to zero. Returns offending groups. */
export function verifyBalances() {
  return [...idx().bal].map(([g, m]) => ({ g, net: sum([...m.values()]) })).filter((x) => x.net !== 0);
}

/* ---------------- audit ---------------- */
export const recentAudit = (limit = 100) =>
  all<{ id: number; entity: string; entity_id: string; action: string; at: string }>('audit_log').sort((a, b) => b.id - a.id).slice(0, limit)
    .map(({ id, entity, entity_id, action, at }) => ({ id, entity, entity_id, action, at }));

/* ---------------- payment reminders ---------------- */
// Expected-payment dates for group members are kept on this device (settings), like a note to yourself.
// Personal records use their own due date.
const dueKey = (groupId: string, personId: string) => `due:${groupId}:${personId}`;
export const getGroupDue = (groupId: string, personId: string) => getSetting(dueKey(groupId, personId)) || null;
export const setGroupDue = (groupId: string, personId: string, ymd: string | null) => setSetting(dueKey(groupId, personId), ymd ?? '');
export function setLoanDue(loanId: string, ymd: string | null) {
  const l = get<Loan>('loans', loanId);
  if (ymd && l && ymd < l.date) throw new UserError('The date must be on or after the day the money was given');
  if (l) put('loans', { ...l, due_date: ymd, updated_at: nowIso() });
}

export type Due = { key: string; personId: string; name: string; phone: string | null; amount: number; interest: number; currency: string | null; date: string; loanId?: string; groupId?: string; groupName?: string };

/** Money you expected by today that has not come in yet (oldest first). Snoozed items come back the next day. */
export function dueReminders(day = today()): Due[] {
  const out: Due[] = [];
  const snoozed = (k: string) => (getSetting('snooze:' + k) ?? '') >= day;
  for (const l of listLoans({ direction: 'out' })) {
    const k = 'loan:' + l.id, p = getPerson(l.person_id);
    if (p && l.due_date && l.due_date <= day && l.outstanding > 0 && !snoozed(k))
      out.push({ key: k, personId: l.person_id, name: p.name, phone: p.phone, amount: l.outstanding, interest: l.interest_due, currency: null, date: l.due_date, loanId: l.id });
  }
  for (const r of all<{ key: string; value: string }>('settings')) {
    if (!r.key.startsWith('due:') || !r.value || r.value > day) continue;
    const [, gid, pid] = r.key.split(':'), g = getGroup(gid), p = getPerson(pid), owes = -(groupBalances(gid)[pid] ?? 0);
    if (g && p && !g.archived && !g.hidden && owes > 0 && !snoozed(r.key))
      out.push({ key: r.key, personId: pid, name: p.name, phone: p.phone, amount: owes, interest: groupInterest(gid, day)[pid] ?? 0, currency: g.currency, date: r.value, groupId: gid, groupName: g.name });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** Ask again tomorrow. */
export const snoozeDue = (key: string, day = today()) => setSetting('snooze:' + key, day);

/* ---------------- My Spends (your own spending; never touches groups or the personal ledger) ---------------- */
export const getSpend = (id: string) => get<Spend>('spends', id);
export function saveSpend(x: { id?: string; date: string; amount: number; currency: string; category?: string | null; method?: string | null; note?: string | null; fx?: Fx | null }): string {
  if (!Number.isInteger(x.amount) || x.amount <= 0) throw new UserError('Amount must be greater than zero');
  if (!isYmd(x.date)) throw new UserError('Invalid date');
  if (!/^[A-Z]{3}$/.test(x.currency)) throw new UserError('Choose a currency');
  fxCheck(x.fx);
  const note = nn(x.note);
  if (note && note.length > 200) throw new UserError('Note is too long');
  const ts = nowIso(), id = x.id ?? newId(), ex = getSpend(id);
  put('spends', { id, date: x.date, amount: x.amount, currency: x.currency, category: cleanCategory(x.category), method: nn(x.method), note, fx: x.fx ?? null, created_at: ex?.created_at ?? ts, updated_at: ts });
  return id;
}
export const deleteSpend = (id: string) => del('spends', id);
/** Spends between two dates (inclusive), newest first. */
export const listSpends = (from: string, to: string) =>
  all<Spend>('spends').filter((x) => x.date >= from && x.date <= to).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
/** A spend in `home` currency (today's saved rate when it was recorded in another one). */
export const spendIn = (x: Spend, home: string) => (x.currency === home ? x.amount : toCurrency(x.amount, x.currency, home) ?? x.amount);

/* ---------------- currency exchange notes (reference only: never in balances or totals) ---------------- */
export const getExchange = (id: string) => get<Exchange>('exchanges', id);
export const listExchanges = (groupId: string) =>
  all<Exchange>('exchanges').filter((x) => x.group_id === groupId).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
export function saveExchange(x: { id?: string; groupId: string; date: string; fromCur: string; fromAmt: number; toCur: string; toAmt: number; personId?: string | null; location?: string | null; note?: string | null }): string {
  if (!getGroup(x.groupId)) throw new UserError('Group not found');
  if (!Number.isInteger(x.fromAmt) || x.fromAmt <= 0 || !Number.isInteger(x.toAmt) || x.toAmt <= 0) throw new UserError('Enter both amounts');
  if (!/^[A-Z]{3}$/.test(x.fromCur) || !/^[A-Z]{3}$/.test(x.toCur)) throw new UserError('Choose both currencies');
  if (x.fromCur === x.toCur) throw new UserError('Choose two different currencies');
  if (!isYmd(x.date)) throw new UserError('Invalid date');
  const location = nn(x.location), note = nn(x.note);
  if ((location?.length ?? 0) > 80 || (note?.length ?? 0) > 200) throw new UserError('Location or note is too long');
  const ts = nowIso(), id = x.id ?? newId(), ex = getExchange(id);
  put('exchanges', { id, group_id: x.groupId, date: x.date, from_cur: x.fromCur, from_amt: x.fromAmt, to_cur: x.toCur, to_amt: x.toAmt, person_id: x.personId ?? null, location, note, created_at: ex?.created_at ?? ts, updated_at: ts });
  return id;
}
export const deleteExchange = (id: string) => del('exchanges', id);
/** What you got per unit given: ₹50,000 → $600 = 0.012 USD per INR (and 83.33 INR per USD). */
export const exchangeRate = (x: Pick<Exchange, 'from_amt' | 'to_amt'>) => x.to_amt / x.from_amt;

export type ExchangeCost = { rate: number; path: string[]; got: number; cost: number };
/**
 * What one unit of each currency really cost in the group currency, from the group's exchange notes.
 * Follows chains (INR → USD → VND: the VND cost is the INR spent on the USD that bought it) and averages
 * several exchanges into the same currency by amount. Notes recorded into the group currency are ignored.
 * ponytail: one weighted average per currency (no FIFO lots); fine for trip-sized notes.
 */
export function exchangeCosts(groupId: string): Map<string, ExchangeCost> {
  const g = getGroup(groupId);
  const out = new Map<string, ExchangeCost>();
  if (!g) return out;
  const xs = listExchanges(groupId).reverse(); // oldest first
  out.set(g.currency, { rate: 1, path: [g.currency], got: 0, cost: 0 });
  const done = new Set<string>();
  for (let more = true; more;) { // repeat: a later note can unlock an earlier one (USD→VND noted before INR→USD)
    more = false;
    for (const x of xs) {
      const a = out.get(x.from_cur);
      if (done.has(x.id) || !a || x.to_cur === g.currency) continue;
      done.add(x.id); more = true;
      const prev = out.get(x.to_cur), got = (prev?.got ?? 0) + x.to_amt, cost = (prev?.cost ?? 0) + x.from_amt * a.rate;
      out.set(x.to_cur, { rate: cost / got, path: prev && prev.path.length <= a.path.length + 1 ? prev.path : [...a.path, x.to_cur], got, cost });
    }
  }
  out.delete(g.currency);
  return out;
}
/** Currencies entries of a group were paid in (group currency first). */
export function groupCurrencies(groupId: string): string[] {
  const g = getGroup(groupId);
  if (!g) return [];
  const s = new Set(groupTxns(groupId).map((t) => t.fx?.currency ?? g.currency));
  return [g.currency, ...[...s].filter((k) => k !== g.currency).sort()];
}

/* ---------------- things lent or borrowed (no money in any total) ---------------- */
export type ThingSummary = Thing & { person_name: string; phone: string | null; days: number; overdue: boolean };
export const getThing = (id: string) => get<Thing>('things', id);
export const thingsOfLoan = (loanId: string) => all<Thing>('things').filter((x) => x.loan_id === loanId);
function thingSummary(x: Thing, day = today()): ThingSummary | null {
  const p = getPerson(x.person_id);
  if (!p) return null;
  return { ...x, person_name: p.name, phone: p.phone, days: Math.max(0, daysBetween(x.date, x.returned_on ?? day)), overdue: !x.returned_on && !!x.due_date && x.due_date < day };
}
/** Open ones first (overdue, then soonest due), returned ones last (latest first). */
export function listThings(f: { personId?: string; loanId?: string } = {}): ThingSummary[] {
  const day = today();
  return all<Thing>('things').filter((x) => (!f.personId || x.person_id === f.personId) && (!f.loanId || x.loan_id === f.loanId))
    .map((x) => thingSummary(x, day)).filter((x): x is ThingSummary => !!x)
    .sort((a, b) => (+!!a.returned_on - +!!b.returned_on) || (a.returned_on ? (b.returned_on ?? '').localeCompare(a.returned_on) : (+b.overdue - +a.overdue) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || b.date.localeCompare(a.date)));
}
export function saveThing(x: { id?: string; personId: string; direction: 'out' | 'in'; name: string; qty?: number | null; date: string; dueDate?: string | null; returnedOn?: string | null; value?: number | null; loanId?: string | null; note?: string | null }): string {
  const name = x.name.trim().replace(/\s+/g, ' ');
  if (!name) throw new UserError('What is the thing? Give it a name');
  if (name.length > 60) throw new UserError('Name is too long');
  if (!getPerson(x.personId)) throw new UserError('Choose who it is with');
  if (x.qty != null && (!Number.isInteger(x.qty) || x.qty < 1 || x.qty > 9999)) throw new UserError('Quantity must be 1 to 9999');
  if (!isYmd(x.date)) throw new UserError('Invalid date');
  if (x.dueDate && (!isYmd(x.dueDate) || x.dueDate < x.date)) throw new UserError('Return-by date must be on or after the date given');
  if (x.returnedOn && (!isYmd(x.returnedOn) || x.returnedOn < x.date)) throw new UserError('Returned date must be on or after the date given');
  if (x.value != null && (!Number.isInteger(x.value) || x.value < 0 || x.value > 1e13)) throw new UserError('Check the value');
  if (x.loanId && !getLoan(x.loanId)) throw new UserError('Money record not found');
  const note = nn(x.note);
  if ((note?.length ?? 0) > 500) throw new UserError('Note is too long');
  const id = x.id ?? newId(), ex = getThing(id), t = nowIso();
  tx(() => put('things', { id, person_id: x.personId, direction: x.direction, name, qty: x.qty && x.qty > 1 ? x.qty : null, date: x.date, due_date: x.dueDate || null,
    returned_on: x.returnedOn || null, value: x.value || null, loan_id: x.loanId ?? null, note, created_at: ex?.created_at ?? t, updated_at: t }));
  return id;
}
export function markThingReturned(id: string, on: string | null = today()) {
  const x = getThing(id);
  if (!x) return;
  if (on && on < x.date) throw new UserError('Returned date must be on or after the date given');
  tx(() => put('things', { ...x, returned_on: on, updated_at: nowIso() }));
}
export function deleteThing(id: string) {
  const x = getThing(id);
  if (!x) return;
  tx(() => { audit('thing', id, 'delete', x); del('things', id); });
}
export function thingTotals() {
  const xs = listThings().filter((x) => !x.returned_on);
  return { lent: xs.filter((x) => x.direction === 'out').length, held: xs.filter((x) => x.direction === 'in').length, overdue: xs.filter((x) => x.overdue).length,
    returned: count('things') - xs.length };
}

/* ---------------- PIN for Groups › Hidden (off by default; never exported in backups) ---------------- */
const pinHash = (salt: string, pin: string) => bytesToHex(sha256(utf8ToBytes(salt + ':' + pin)));
export const hasHiddenPin = () => !!getSetting('hiddenPin');
export function setHiddenPin(pin: string | null) {
  if (pin != null && !/^\d{4}$/.test(pin)) throw new UserError('The PIN must be 4 digits');
  if (pin == null) return setSetting('hiddenPin', '');
  const salt = bytesToHex(randomBytes(16));
  setSetting('hiddenPin', salt + ':' + pinHash(salt, pin));
}
export function checkHiddenPin(pin: string) {
  const [salt, h] = (getSetting('hiddenPin') ?? '').split(':');
  return !!salt && pinHash(salt, pin) === h;
}
