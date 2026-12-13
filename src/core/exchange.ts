import { z } from 'zod';
import { sha256 } from '@noble/hashes/sha2.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { bytesToHex, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToUtf8 } from '@noble/ciphers/utils.js';
import { isYmd } from './id';
import { validateShares } from './split';

export const APP_ID = 'SplitMoney';
export const FORMAT_VERSION = 1;
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const FILE_EXT = '.splitmoney.json';

/* ---------- schema (strict: unknown keys rejected) ---------- */
const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const ts = z.string().max(40).refine((s) => !isNaN(Date.parse(s)), 'bad timestamp');
const ymd = z.string().refine(isYmd, 'bad date');
const txt = (n: number) => z.string().max(n);
const money = z.number().int().nonnegative().max(1e13);
// Optional so files from older versions still import; only written when interest is on.
// Entered in another currency: original amount (and ATM/bank fee) in that currency, and the rate used (1 currency = rate × record currency).
const code = z.string().regex(/^[A-Z]{3}$/);
const FxZ = z.strictObject({ currency: code, amount: money, fee: money.optional(), rate: z.number().positive().max(1e9) }).nullable().optional();
const FeeZ = z.strictObject({ amount: money.positive(), mode: z.enum(['split', 'payer']) }).nullable().optional();
const InterestZ = z.strictObject({ rate: z.number().int().min(1).max(10000), period: z.enum(['month', 'quarter', 'half', 'year']), from: ymd }).nullable().optional();

export const PersonZ = z.strictObject({ id, name: txt(80).min(1), phone: txt(24).nullable(), notes: txt(2000).nullable(), is_self: z.union([z.literal(0), z.literal(1)]), created_at: ts, updated_at: ts });
export const GroupZ = z.strictObject({
  id, name: txt(60).min(1), description: txt(500).nullable(), category: txt(30), icon: txt(30), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  currency: code, archived: z.union([z.literal(0), z.literal(1)]), source_group_id: id.nullable(), created_at: ts, updated_at: ts, interest: InterestZ,
  round: z.boolean().nullable().optional(), // round figures for this group (absent: the app's default)
  hidden: z.literal(1).nullable().optional(), // kept out of every list and total outside the group itself
});
export const MemberZ = z.strictObject({ group_id: id, person_id: id, joined_at: ts });
export const TxnZ = z.strictObject({
  id, group_id: id, kind: z.enum(['expense', 'settlement', 'refund', 'adjustment']), description: txt(120).min(1), notes: txt(2000).nullable(),
  amount: money.positive(), split_mode: z.enum(['equal', 'exact', 'percent', 'shares']), category: txt(30).nullable(), payment_method: txt(40).nullable(),
  date: ymd, status: z.enum(['active', 'cancelled']), source_id: id.nullable(), created_at: ts, updated_at: ts, fx: FxZ, fee: FeeZ,
});
export const ShareZ = z.strictObject({ txn_id: id, person_id: id, paid: money, owed: money, input: z.number().int().nullable() });
export const LoanZ = z.strictObject({
  id, person_id: id, direction: z.enum(['out', 'in']), type: z.enum(['lend', 'borrow', 'credit', 'debit', 'advance', 'custom']), label: txt(40).nullable(),
  amount: money.positive(), date: ymd, due_date: ymd.nullable(), description: txt(120).nullable(), notes: txt(2000).nullable(), payment_method: txt(40).nullable(), created_at: ts, updated_at: ts, interest: InterestZ, fx: FxZ,
});
export const LoanPaymentZ = z.strictObject({ id, loan_id: id, kind: z.enum(['repayment', 'refund', 'adjustment', 'interest', 'writeoff']), amount: money.positive(), date: ymd, note: txt(500).nullable(), payment_method: txt(40).nullable(), created_at: ts, fx: FxZ });
export const ExchangeZ = z.strictObject({ id, group_id: id, date: ymd, from_cur: code, from_amt: money.positive(), to_cur: code, to_amt: money.positive(), person_id: id.nullable(), location: txt(80).nullable(), note: txt(200).nullable(), created_at: ts, updated_at: ts });
export const SpendZ = z.strictObject({ id, date: ymd, amount: money.positive(), currency: code, category: txt(30).nullable(), method: txt(40).nullable(), note: txt(200).nullable(), fx: FxZ, created_at: ts, updated_at: ts });

export const ThingZ = z.strictObject({ id, person_id: id, direction: z.enum(['out', 'in']), name: txt(60).min(1), qty: z.number().int().min(1).max(9999).nullable(), date: ymd, due_date: ymd.nullable(),
  returned_on: ymd.nullable(), value: money.nullable(), loan_id: id.nullable(), note: txt(500).nullable(), created_at: ts, updated_at: ts });

const LIM = 500_000;
export const PayloadZ = z.strictObject({
  people: z.array(PersonZ).max(50_000),
  groups: z.array(GroupZ).max(10_000),
  members: z.array(MemberZ).max(200_000),
  transactions: z.array(TxnZ).max(LIM),
  shares: z.array(ShareZ).max(LIM * 4),
  loans: z.array(LoanZ).max(LIM),
  loanPayments: z.array(LoanPaymentZ).max(LIM),
  spends: z.array(SpendZ).max(LIM).optional(), // full backups only, and only when there are any
  exchanges: z.array(ExchangeZ).max(LIM).optional(), // only when there are any
  things: z.array(ThingZ).max(LIM).optional(), // full backups only, and only when there are any
});
export type Payload = z.infer<typeof PayloadZ>;

export const PackageZ = z.strictObject({
  app: z.literal(APP_ID),
  formatVersion: z.number().int(),
  appVersion: txt(20),
  exportedAt: ts,
  scope: z.enum(['group', 'full']),
  includesContactInfo: z.boolean(),
  payload: PayloadZ,
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
});
export type Package = z.infer<typeof PackageZ>;

const EncryptedZ = z.strictObject({
  app: z.literal(APP_ID), formatVersion: z.number().int(), encrypted: z.literal(true),
  kdf: z.strictObject({ name: z.literal('pbkdf2-sha256'), iterations: z.number().int().min(10_000).max(2_000_000), salt: z.string().max(64) }),
  cipher: z.strictObject({ name: z.literal('aes-256-gcm'), nonce: z.string().max(64) }),
  data: z.string(),
});

/* ---------- canonical JSON + checksum ---------- */
/** Deterministic JSON: object keys sorted at every level (native stringify does the heavy lifting). */
export function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, val) => {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return val;
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(val).sort()) o[k] = val[k];
    return o;
  });
}
export const checksumOf = (payload: unknown) => bytesToHex(sha256(utf8ToBytes(canonical(payload))));

export function makePackage(scope: Package['scope'], payload: Payload, appVersion: string, includesContactInfo: boolean): Package {
  return { app: APP_ID, formatVersion: FORMAT_VERSION, appVersion, exportedAt: new Date().toISOString(), scope, includesContactInfo, payload, checksum: checksumOf(payload) };
}

/* ---------- base64 ---------- */
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/* ---------- optional password encryption ---------- */
// ponytail: pure-JS PBKDF2 is slow on Hermes (~seconds at 150k iters); swap for native KDF if users complain.
const ITER = 150_000;
const deriveKey = (password: string, salt: Uint8Array, iterations: number) => pbkdf2Async(sha256, utf8ToBytes(password), salt, { c: iterations, dkLen: 32 });

export async function encryptPackage(json: string, password: string): Promise<string> {
  if (password.length < 6) throw new Error('Password must be at least 6 characters');
  const salt = randomBytes(16), nonce = randomBytes(12);
  const key = await deriveKey(password, salt, ITER);
  const data = gcm(key, nonce).encrypt(utf8ToBytes(json));
  return JSON.stringify({ app: APP_ID, formatVersion: FORMAT_VERSION, encrypted: true, kdf: { name: 'pbkdf2-sha256', iterations: ITER, salt: b64(salt) }, cipher: { name: 'aes-256-gcm', nonce: b64(nonce) }, data: b64(data) });
}

export class ImportError extends Error {}

/** Parse raw file text. Returns 'needs-password' if encrypted and no password given. */
export async function parsePackage(text: string, password?: string): Promise<Package | 'needs-password'> {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError('File is too large to import (limit 25 MB).');
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new ImportError('This file is not a valid SplitMoney backup (unreadable or corrupted).'); }
  if (!raw || typeof raw !== 'object' || raw.app !== APP_ID) throw new ImportError('This file was not created by SplitMoney.');
  if (typeof raw.formatVersion !== 'number' || raw.formatVersion > FORMAT_VERSION || raw.formatVersion < 1)
    throw new ImportError(`Unsupported backup version (${raw.formatVersion}). Please update SplitMoney.`);
  if (raw.encrypted) {
    const e = EncryptedZ.safeParse(raw);
    if (!e.success) throw new ImportError('Encrypted backup is damaged.');
    if (!password) return 'needs-password';
    try {
      const key = await deriveKey(password, unb64(e.data.kdf.salt), e.data.kdf.iterations);
      const plain = gcm(key, unb64(e.data.cipher.nonce)).decrypt(unb64(e.data.data));
      raw = JSON.parse(bytesToUtf8(plain));
    } catch { throw new ImportError('Wrong password, or the file is damaged.'); }
    if (raw?.app !== APP_ID) throw new ImportError('Encrypted content is not a SplitMoney backup.');
  }
  const r = PackageZ.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new ImportError(`Backup structure is invalid at ${i.path.join('.') || 'root'}: ${i.message}`);
  }
  if (checksumOf(r.data.payload) !== r.data.checksum) throw new ImportError('Integrity check failed: the file was modified or corrupted.');
  const err = validatePayload(r.data);
  if (err) throw new ImportError(err);
  return r.data;
}

/** Referential + financial integrity of a payload. Returns an error message or null. */
export function validatePayload(pkg: Package): string | null {
  const p = pkg.payload;
  const uniq = (xs: string[], what: string) => (new Set(xs).size !== xs.length ? `Duplicate ${what} IDs in file` : null);
  const dup = uniq(p.people.map((x) => x.id), 'person') ?? uniq(p.groups.map((x) => x.id), 'group') ?? uniq(p.transactions.map((x) => x.id), 'transaction') ?? uniq(p.loans.map((x) => x.id), 'loan') ?? uniq(p.loanPayments.map((x) => x.id), 'repayment');
  if (dup) return dup;
  if (pkg.scope === 'group' && (p.groups.length !== 1 || p.loans.length || p.loanPayments.length || p.spends?.length || p.things?.length)) return 'Group export must contain exactly one group and no personal records';
  const people = new Set(p.people.map((x) => x.id)), groups = new Set(p.groups.map((x) => x.id));
  const memberKey = new Set<string>();
  for (const m of p.members) {
    if (!groups.has(m.group_id) || !people.has(m.person_id)) return 'Group member refers to a missing group or person';
    memberKey.add(m.group_id + '|' + m.person_id);
  }
  const sharesBy = new Map<string, typeof p.shares>();
  const txnGroup = new Map(p.transactions.map((t) => [t.id, t.group_id]));
  for (const s of p.shares) {
    const g = txnGroup.get(s.txn_id);
    if (!g) return 'Transaction share refers to a missing transaction';
    if (!memberKey.has(g + '|' + s.person_id)) return 'Transaction participant is not a member of its group';
    (sharesBy.get(s.txn_id) ?? sharesBy.set(s.txn_id, []).get(s.txn_id)!).push(s);
  }
  const loanIds = new Set(p.loans.map((l) => l.id));
  for (const x of p.things ?? []) if (!people.has(x.person_id) || (x.loan_id && !loanIds.has(x.loan_id))) return 'A lent or borrowed thing refers to a missing person or money record';
  for (const x of p.exchanges ?? []) if (!groups.has(x.group_id) || (x.person_id && !people.has(x.person_id))) return 'Currency exchange note refers to a missing group or person';
  for (const t of p.transactions) {
    if (!groups.has(t.group_id)) return `Transaction "${t.description}" refers to a missing group`;
    const err = validateShares(t.kind, t.amount, (sharesBy.get(t.id) ?? []).map((s) => ({ personId: s.person_id, paid: s.paid, owed: s.owed })));
    if (err) return `Transaction "${t.description}" (${t.date}): ${err}`;
  }
  const loans = new Map(p.loans.map((l) => [l.id, l]));
  for (const l of p.loans) if (!people.has(l.person_id)) return 'Personal record refers to a missing person';
  const paidBy = new Map<string, number>();
  for (const lp of p.loanPayments) {
    if (!loans.has(lp.loan_id)) return 'Repayment refers to a missing record';
    if (lp.kind === 'interest') continue; // interest is paid on top of the amount
    paidBy.set(lp.loan_id, (paidBy.get(lp.loan_id) ?? 0) + lp.amount);
  }
  for (const [lid, v] of paidBy) if (v > loans.get(lid)!.amount) return 'Repayments exceed the original amount';
  if (p.people.filter((x) => x.is_self).length > 1) return 'File contains more than one owner profile';
  return null;
}

/* ---------- CSV ---------- */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = "'" + s; // spreadsheet formula injection guard
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
