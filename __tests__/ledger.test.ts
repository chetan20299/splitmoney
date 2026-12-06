import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';

// Trigger-maintained balances must always equal a full recomputation.
afterEach(() => { try { expect(R.verifyBalances()).toEqual([]); } catch (e) { if (!String(e).includes('not initialised')) throw e; } });
import { computeSplit, buildShares } from '../src/core/split';

function seed() {
  freshDb();
  const me = R.savePerson({ name: 'A (me)', is_self: true });
  const [b, c, d] = ['B', 'C', 'D'].map((name) => R.savePerson({ name }));
  const friends = R.saveGroup({ name: 'Friends', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b, c, d] });
  const travel = R.saveGroup({ name: 'Travel', category: 'travel', icon: 'plane', color: '#059669', currency: 'INR', memberIds: [me, b] });
  return { me, b, c, d, friends, travel };
}
const expense = (groupId: string, payer: string, amount: number, ids: string[], extra: Partial<R.TxnInput> = {}) =>
  R.saveTxn({ groupId, kind: 'expense', description: 'Dinner', amount, splitMode: 'equal', date: '2026-11-01',
    shares: buildShares([{ personId: payer, amount }], computeSplit(amount, 'equal', ids.map((personId) => ({ personId, value: 0 })))), ...extra }, { isNew: true });

describe('group ledger', () => {
  test('groups are isolated; cross-group participants', () => {
    const s = seed();
    expense(s.friends, s.me, 200000, [s.me, s.b, s.c, s.d]);
    expense(s.travel, s.me, 200000, [s.me, s.b]);
    expect(R.groupBalances(s.friends)).toEqual({ [s.me]: 150000, [s.b]: -50000, [s.c]: -50000, [s.d]: -50000 });
    expect(R.groupBalances(s.travel)).toEqual({ [s.me]: 100000, [s.b]: -100000 });
    const dash = R.dashboard();
    expect(dash.groupReceivable).toBe(250000);
    expect(dash.totalExpenses).toBe(400000);
  });

  test('non-member cannot be allocated', () => {
    const s = seed();
    expect(() => expense(s.travel, s.me, 1000, [s.me, s.c])).toThrow(/member/);
  });

  test('duplicate submit with same id saves once', () => {
    const s = seed();
    const id = 'fixed-id-1';
    expense(s.friends, s.me, 1000, [s.me, s.b], { id });
    expense(s.friends, s.me, 1000, [s.me, s.b], { id });
    expect(R.groupStats(s.friends).count).toBe(1);
  });

  test('partial + full settlement, cancel, edit, delete', () => {
    const s = seed();
    const t = expense(s.travel, s.me, 200000, [s.me, s.b]);
    R.recordSettlement({ groupId: s.travel, from: s.b, to: s.me, amount: 40000, date: '2026-11-02' });
    expect(R.groupBalances(s.travel)[s.b]).toBe(-60000);
    R.recordSettlement({ groupId: s.travel, from: s.b, to: s.me, amount: 60000, date: '2026-11-03' });
    expect(R.groupBalances(s.travel)[s.b]).toBe(0);
    // edit expense to 3000: B owes 500 more
    R.saveTxn({ id: t, groupId: s.travel, kind: 'expense', description: 'Hotel', amount: 300000, splitMode: 'equal', date: '2026-11-01',
      shares: buildShares([{ personId: s.me, amount: 300000 }], computeSplit(300000, 'equal', [s.me, s.b].map((personId) => ({ personId, value: 0 })))) }, { isNew: false });
    expect(R.groupBalances(s.travel)[s.b]).toBe(-50000);
    R.setTxnStatus(t, 'cancelled');
    expect(R.groupBalances(s.travel)[s.b]).toBe(100000); // B overpaid now
    R.setTxnStatus(t, 'active');
    R.deleteTxn(t);
    expect(R.getTxn(t)).toBeUndefined();
    expect(R.recentAudit().some((a) => a.action === 'delete' && a.entity_id === t)).toBe(true);
  });

  test('refund lowers spend', () => {
    const s = seed();
    expense(s.travel, s.me, 100000, [s.me, s.b]);
    expense(s.travel, s.me, 40000, [s.me, s.b], { kind: 'refund' });
    expect(R.groupStats(s.travel).spent).toBe(60000);
    expect(R.groupBalances(s.travel)[s.b]).toBe(-30000);
  });

  test('cannot remove member with transactions; cannot delete person in use', () => {
    const s = seed();
    expense(s.travel, s.me, 1000, [s.me, s.b]);
    expect(() => R.removeMember(s.travel, s.b)).toThrow(R.UserError);
    expect(() => R.deletePerson(s.b)).toThrow(R.UserError);
    R.removeMember(s.friends, s.d);
    expect(R.groupMembers(s.friends)).toHaveLength(3);
  });

  test('history filters & status', () => {
    const s = seed();
    expense(s.friends, s.me, 200000, [s.me, s.b, s.c, s.d]);
    expense(s.travel, s.b, 5000, [s.me, s.b]);
    expect(R.listHistory({ groupId: s.travel })).toHaveLength(1);
    expect(R.listHistory({ personId: s.c })).toHaveLength(1);
    expect(R.listHistory({ status: 'pending' })).toHaveLength(2);
    const row = R.listHistory({ groupId: s.travel })[0];
    expect(row.my_net).toBe(-2500);
  });
});

describe('personal ledger', () => {
  test('spec example: lend 10000, repay 2000 + 3000 = 5000 outstanding', () => {
    const s = seed();
    const loan = R.saveLoan({ personId: s.b, type: 'lend', amount: 1000000, date: '2026-01-01', dueDate: '2026-02-01' }, { isNew: true });
    R.addLoanPayment({ loanId: loan, amount: 200000, date: '2026-01-10' });
    R.addLoanPayment({ loanId: loan, amount: 300000, date: '2026-01-20' });
    expect(R.getLoan(loan)!.outstanding).toBe(500000);
    expect(() => R.addLoanPayment({ loanId: loan, amount: 600000, date: '2026-01-21' })).toThrow(/more than/);
    const t = R.personalTotals();
    expect(t).toMatchObject({ lent: 1000000, received: 500000, receivable: 500000, overdue: 500000 });
    // independent of groups
    expect(R.groupBalances(s.travel)[s.b]).toBe(0);
  });

  test('borrowing and full repayment', () => {
    const s = seed();
    const l = R.saveLoan({ personId: s.c, type: 'borrow', amount: 5000, date: '2026-01-01' }, { isNew: true });
    R.addLoanPayment({ loanId: l, amount: 5000, date: '2026-01-02' });
    expect(R.personalTotals()).toMatchObject({ borrowed: 5000, paid: 5000, payable: 0, settledCount: 1 });
    expect(() => R.saveLoan({ personId: s.me, type: 'lend', amount: 1, date: '2026-01-01' }, { isNew: true })).toThrow();
  });
});

describe('performance', () => {
  test('10,000 transactions: balances + history stay fast', () => {
    const s = seed();
    require('../src/db/store').tx(() => { for (let i = 0; i < 10000; i++) expense(i % 2 ? s.friends : s.travel, i % 3 ? s.me : s.b, 1000 + i, i % 2 ? [s.me, s.b, s.c, s.d] : [s.me, s.b]); });
    const t0 = Date.now();
    const bal = R.groupBalances(s.friends);
    R.listGroups();
    R.listHistory({}, 50, 0);
    R.dashboard();
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(Object.values(bal).reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe('balance triggers', () => {
  test('random add / edit / cancel / restore / kind-flip / delete / group delete keep balances exact', () => {
    const s = seed();
    let seedN = 7;
    const rnd = (n: number) => (seedN = (seedN * 48271) % 2147483647) % n;
    const groups = [s.friends, s.travel];
    const ids: string[] = [];
    for (let i = 0; i < 300; i++) {
      const op = rnd(6);
      if (op < 2 || !ids.length) {
        const g = groups[rnd(2)];
        const mem = R.groupMembers(g).map((m) => m.id);
        const parts = mem.filter(() => rnd(2)).length ? mem.filter((_, k) => k % 2 === rnd(2) || k === 0) : [mem[0]];
        ids.push(expense(g, mem[rnd(mem.length)], 1 + rnd(50000), parts, { kind: rnd(5) ? 'expense' : 'refund' }));
      } else {
        const id = ids[rnd(ids.length)];
        const t = R.getTxn(id);
        if (!t) continue;
        if (op === 2) R.setTxnStatus(id, t.status === 'active' ? 'cancelled' : 'active');
        if (op === 3) R.saveTxn({ id, groupId: t.group_id, kind: t.kind === 'refund' ? 'expense' : 'refund', description: 'x', amount: t.amount, splitMode: 'exact', date: t.date, shares: R.getShares(id) }, { isNew: false });
        if (op === 4) { const sh = R.getShares(id); const amt = t.amount + 2; R.saveTxn({ id, groupId: t.group_id, kind: t.kind, description: 'y', amount: amt, splitMode: 'exact', date: t.date, shares: buildShares([{ personId: sh[0].personId, amount: amt }], computeSplit(amt, 'equal', sh.map((x) => ({ personId: x.personId, value: 0 })))) }, { isNew: false }); }
        if (op === 5) R.deleteTxn(id);
      }
      if (i % 50 === 0) expect(R.verifyBalances()).toEqual([]);
    }
    R.deleteGroup(s.travel);
    expect(R.verifyBalances()).toEqual([]);
    expect(R.groupBalances(s.travel)).toEqual({});
    expect(R.groupTxns(s.travel)).toEqual([]);
    // independent recomputation from raw shares must match the derived balances
    for (const g of [s.friends]) {
      const want: Record<string, number> = {};
      for (const m of R.groupMembers(g)) want[m.id] = 0;
      for (const t of R.groupTxns(g)) if (t.status === 'active') for (const x of t.shr) want[x.personId] += t.kind === 'refund' ? x.owed - x.paid : x.paid - x.owed;
      expect(R.groupBalances(g)).toEqual(want);
    }
  });
});

test('group PDF shows signed +green / −red balances and two-shade rows', () => {
  const { groupReportBlocks, reportHtml } = require('../src/services/pdf');
  const s = seed();
  expense(s.travel, s.me, 200000, [s.me, s.b]);
  const r = groupReportBlocks(s.travel);
  const html: string = reportHtml(r.title, r.subtitle, r.blocks);
  expect(html).toContain('class="r g">+₹1,000');
  expect(html).toContain('class="r red">−₹1,000');
  expect(html).toContain('nth-child(odd) td { background: #F4F7FE; }');
  expect(html).toContain('nth-child(even) td { background: #E3EBFB; }');
  expect(html).not.toContain('undefined');
});

describe('payment methods, categories, group filters', () => {
  test('custom categories: built-in names map to ids, other text kept as a custom name', () => {
    expect(R.cleanCategory('food')).toBe('food');
    expect(R.cleanCategory('  drinks ')).toBe('drinks');
    expect(R.cleanCategory('Bills & Utilities')).toBe('bills');
    expect(R.cleanCategory('Pet   care')).toBe('Pet care');
    expect(R.cleanCategory('')).toBeNull();
    expect(R.cleanCategory('x'.repeat(50))).toHaveLength(30);
    expect(R.categoryName('food')).toBe('Food');
    expect(R.categoryName('Pet care')).toBe('Pet care');
    const s = seed();
    const id = expense(s.travel, s.me, 1000, [s.me, s.b], { category: 'Pet care', paymentMethod: 'Card' });
    expect(R.getTxn(id)!.category).toBe('Pet care');
    expect(R.customCategories()).toEqual(['Pet care']);
  });

  test('history filters by payment method and category; group PDF can be filtered', () => {
    const { groupReportBlocks, reportHtml } = require('../src/services/pdf');
    const s = seed();
    expense(s.travel, s.me, 10000, [s.me, s.b], { category: 'food', paymentMethod: 'Cash', description: 'Lunch' });
    expense(s.travel, s.b, 30000, [s.me, s.b], { category: 'drinks', paymentMethod: 'Card', description: 'Bar' });
    expense(s.travel, s.me, 5000, [s.me, s.b], { category: 'Gifts', paymentMethod: 'UPI', description: 'Flowers' });
    expect(R.listHistory({ groupId: s.travel, methods: ['Cash'] }).map((r) => r.description)).toEqual(['Lunch']);
    expect(R.listHistory({ groupId: s.travel, categories: ['drinks', 'Gifts'] }).map((r) => r.description).sort()).toEqual(['Bar', 'Flowers']);
    expect(R.listHistory({ groupId: s.travel })[0].method).toBeTruthy();

    const full = groupReportBlocks(s.travel);
    const fullHtml: string = reportHtml(full.title, full.subtitle, full.blocks);
    expect(fullHtml).toContain('By payment method');
    expect(fullHtml).toContain('Who paid how');
    expect(fullHtml).toContain('>Card<');
    expect(fullHtml).toContain('Gifts');

    const f = groupReportBlocks(s.travel, { methods: ['Card'] }, 'Paid with Card');
    const html: string = reportHtml(f.title, f.subtitle, f.blocks);
    expect(f.subtitle).toContain('Filtered report · Paid with Card · 1 entry');
    expect(html).toContain('Bar');
    expect(html).not.toContain('Lunch');
    expect(html).toContain('₹300'); // filtered total
    expect(html).not.toContain('undefined');
  });

  test('home group totals never include personal lending', () => {
    const s = seed();
    expense(s.travel, s.me, 20000, [s.me, s.b]);
    R.saveLoan({ personId: s.c, type: 'lend', amount: 50000, date: '2026-11-02', paymentMethod: 'UPI' }, { isNew: true });
    const d = R.dashboard();
    expect(d.groupReceivable).toBe(10000);
    expect(d.groupPayable).toBe(0);
    expect(d.personal.receivable).toBe(50000);
    expect(R.listHistory({ methods: ['UPI'] })[0].src).toBe('loan');
  });

  test('loan report shows payment methods', () => {
    const { loansReportBlocks, reportHtml } = require('../src/services/pdf');
    const s = seed();
    const l = R.saveLoan({ personId: s.c, type: 'lend', amount: 50000, date: '2026-11-02', paymentMethod: 'Cash' }, { isNew: true });
    R.addLoanPayment({ loanId: l, amount: 10000, date: '2026-11-03', paymentMethod: 'UPI' });
    const r = loansReportBlocks('out', 'INR');
    const html: string = reportHtml(r.title, r.subtitle, r.blocks);
    expect(html).toContain('By payment method');
    expect(html).toContain('>Cash<');
    expect(html).toContain('>UPI<');
  });
});
