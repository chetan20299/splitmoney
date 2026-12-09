import { sum } from './money';

export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares';
export type Alloc = { personId: string; amount: number };

/** Largest-remainder apportionment: integer amounts proportional to weights, summing exactly to total. */
export function apportion(total: number, weights: number[]): number[] {
  const W = sum(weights);
  if (W <= 0) throw new Error('Weights must be positive');
  // BigInt: total * w can exceed 2^53 for large amounts with basis-point weights.
  const T = BigInt(total), BW = BigInt(W);
  const raw = weights.map((w) => ({ q: Number((T * BigInt(w)) / BW), r: Number((T * BigInt(w)) % BW) }));
  let left = total - sum(raw.map((x) => x.q));
  const order = raw.map((x, i) => i).sort((a, b) => raw[b].r - raw[a].r || a - b);
  const out = raw.map((x) => x.q);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length]]++;
  return out;
}

export type SplitInput = { personId: string; value: number }; // value meaning depends on mode

/**
 * equal:   value ignored
 * exact:   value = paise
 * percent: value = basis points (100% = 10000)
 * shares:  value = integer weight
 */
export function computeSplit(total: number, mode: SplitMode, parts: SplitInput[]): Alloc[] {
  if (!Number.isInteger(total) || total <= 0) throw new Error('Amount must be greater than zero');
  if (parts.length === 0) throw new Error('Select at least one participant');
  if (new Set(parts.map((p) => p.personId)).size !== parts.length) throw new Error('Duplicate participant');
  const ids = parts.map((p) => p.personId);
  switch (mode) {
    case 'equal':
      return zip(ids, apportion(total, parts.map(() => 1)));
    case 'exact': {
      if (parts.some((p) => !Number.isInteger(p.value) || p.value < 0)) throw new Error('Invalid amount');
      const s = sum(parts.map((p) => p.value));
      if (s !== total) throw new Error(`Amounts add up to ${s}, expected ${total}`);
      return zip(ids, parts.map((p) => p.value));
    }
    case 'percent': {
      if (parts.some((p) => !Number.isInteger(p.value) || p.value < 0)) throw new Error('Invalid percentage');
      if (sum(parts.map((p) => p.value)) !== 10000) throw new Error('Percentages must add up to 100%');
      return zip(ids, apportion(total, parts.map((p) => p.value)));
    }
    case 'shares': {
      if (parts.some((p) => !Number.isInteger(p.value) || p.value < 0)) throw new Error('Invalid share');
      if (sum(parts.map((p) => p.value)) <= 0) throw new Error('Shares must add up to more than zero');
      return zip(ids, apportion(total, parts.map((p) => p.value)));
    }
  }
}

const zip = (ids: string[], amounts: number[]): Alloc[] => ids.map((personId, i) => ({ personId, amount: amounts[i] }));

/** Greedy min-transfer plan from net balances (+ = is owed, − = owes). Input must net to zero. */
export function settlementPlan(balances: Record<string, number>): { from: string; to: string; amount: number }[] {
  const cred = Object.entries(balances).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const debt = Object.entries(balances).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  cred.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  debt.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  const out: { from: string; to: string; amount: number }[] = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].v, cred[j].v);
    out.push({ from: debt[i].id, to: cred[j].id, amount: amt });
    debt[i].v -= amt; cred[j].v -= amt;
    if (!debt[i].v) i++;
    if (!cred[j].v) j++;
  }
  return out;
}

export type TxnKind = 'expense' | 'settlement' | 'refund' | 'adjustment';
export type Share = { personId: string; paid: number; owed: number };

/** Validate a transaction's shares: paid and owed must each sum to the amount. */
export function validateShares(kind: TxnKind, amount: number, shares: Share[]): string | null {
  if (!Number.isInteger(amount) || amount <= 0) return 'Amount must be greater than zero';
  if (shares.some((s) => !Number.isInteger(s.paid) || !Number.isInteger(s.owed) || s.paid < 0 || s.owed < 0)) return 'Invalid share amount';
  if (new Set(shares.map((s) => s.personId)).size !== shares.length) return 'Duplicate participant';
  if (sum(shares.map((s) => s.paid)) !== amount) return 'Payments do not add up to the total';
  if (sum(shares.map((s) => s.owed)) !== amount) return 'Shares do not add up to the total';
  if (kind === 'settlement') {
    const payers = shares.filter((s) => s.paid > 0), recv = shares.filter((s) => s.owed > 0);
    if (payers.length !== 1 || recv.length !== 1 || payers[0].personId === recv[0].personId) return 'A settlement needs one payer and one different receiver';
  }
  return null;
}

/** Net effect of one transaction on each person (+ = group owes them). Refunds reverse the sign. */
export function netEffect(kind: TxnKind, shares: Share[]): Record<string, number> {
  const sign = kind === 'refund' ? -1 : 1;
  const out: Record<string, number> = {};
  for (const s of shares) out[s.personId] = (out[s.personId] ?? 0) + sign * (s.paid - s.owed);
  return out;
}

/** Merge payers + allocations into share rows. */
export function buildShares(payers: Alloc[], allocs: Alloc[]): Share[] {
  const m = new Map<string, Share>();
  const get = (id: string) => m.get(id) ?? (m.set(id, { personId: id, paid: 0, owed: 0 }), m.get(id)!);
  payers.forEach((p) => (get(p.personId).paid += p.amount));
  allocs.forEach((a) => (get(a.personId).owed += a.amount));
  return [...m.values()].filter((s) => s.paid || s.owed);
}

/** Next whole unit: 5010 (₹50.10) → 5100 (₹51). Whole amounts stay as they are. */
export const ceilUnit = (v: number) => Math.ceil(v / 100) * 100;

/**
 * Round-figure shares for a whole-unit total. Everyone else's share goes UP to the next whole unit and `absorb`
 * (the person who paid) takes what is left, so the shares still add up to the total exactly.
 * e.g. ₹1,000 for 3, A paid → B ₹334, C ₹334, A ₹332.
 * Without a payer among them (or if rounding up would leave the payer below zero) the shares are whole numbers
 * as close as possible to the exact split: ₹100 for 3 → ₹34, ₹33, ₹33.
 */
export function roundShares(total: number, allocs: Alloc[], absorb?: string): Alloc[] {
  if (total % 100) throw new Error('Total must be a whole amount');
  if (absorb && allocs.some((a) => a.personId === absorb)) {
    const out = allocs.map((a) => ({ ...a, amount: a.personId === absorb ? 0 : ceilUnit(a.amount) }));
    const left = total - sum(out.map((a) => a.amount));
    if (left >= 0) return out.map((a) => (a.personId === absorb ? { ...a, amount: left } : a));
  }
  const units = apportion(total / 100, allocs.map((a) => a.amount));
  return allocs.map((a, i) => ({ ...a, amount: units[i] * 100 }));
}

/**
 * Add an ATM / bank charge on top of the shares. onlyPayer: that person pays all of it (they withdrew the cash);
 * otherwise it is split in the same proportions as the expense. round: whole units, payer covers the paise.
 * e.g. ₹3,000 split A ₹1,000 / B ₹2,000 + ₹150 fee split → A ₹1,050, B ₹2,100.
 */
export function addFee(allocs: Alloc[], fee: number, onlyPayer?: string | null, round?: { payer?: string }): Alloc[] {
  if (!fee) return allocs;
  let part: Alloc[];
  if (onlyPayer) part = [{ personId: onlyPayer, amount: fee }];
  else {
    const raw = apportion(fee, allocs.map((a) => a.amount)).map((amount, i) => ({ personId: allocs[i].personId, amount }));
    part = round && fee % 100 === 0 ? roundShares(fee, raw, round.payer) : raw;
  }
  const out = allocs.map((a) => ({ ...a }));
  for (const p of part) { const x = out.find((a) => a.personId === p.personId); if (x) x.amount += p.amount; else out.push({ ...p }); }
  return out;
}

/**
 * A bill shared with people outside the group: everyone on the bill pays the same per head, and only the
 * group's heads are recorded. Returns integer minor units; ours + others === total exactly.
 * e.g. ₹900, 3 people, 2 of them in the group → perHead ₹300, ours ₹600, others ₹300.
 */
export function billPart(total: number, people: number, ourHeads: number): { perHead: number; ours: number; others: number } {
  if (!Number.isInteger(total) || total <= 0) throw new Error('Enter the bill amount');
  if (!Number.isInteger(people) || !Number.isInteger(ourHeads) || ourHeads < 1 || people <= ourHeads) throw new Error('Count everyone on the bill, including people outside the group');
  const [ours, others] = apportion(total, [ourHeads, people - ourHeads]);
  return { perHead: Math.round(total / people), ours, others };
}
