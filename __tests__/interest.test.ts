import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';
import { accrue, daysBetween } from '../src/core/interest';
import { computeSplit, buildShares, roundShares, ceilUnit } from '../src/core/split';
import { buildPackage } from '../src/db/transfer';
import { parsePackage } from '../src/core/exchange';

const sumOf = (xs: { amount: number }[]) => xs.reduce((a, b) => a + b.amount, 0);
const eq = (ids: string[]) => ids.map((personId) => ({ personId, value: 0 }));

describe('round figures', () => {
  test('total goes up to the next whole unit', () => {
    expect(ceilUnit(5010)).toBe(5100);
    expect(ceilUnit(5000)).toBe(5000);
    expect(ceilUnit(1)).toBe(100);
  });
  test('others round up, payer absorbs the difference', () => {
    const r = roundShares(100000, computeSplit(100000, 'equal', eq(['A', 'B', 'C'])), 'A');
    expect(r.map((a) => a.amount)).toEqual([33200, 33400, 33400]);
    expect(sumOf(r)).toBe(100000);
  });
  test('payer not sharing: whole units that still add up', () => {
    const r = roundShares(10000, computeSplit(10000, 'equal', eq(['B', 'C', 'D'])), 'A');
    expect(r.every((a) => a.amount % 100 === 0)).toBe(true);
    expect(sumOf(r)).toBe(10000);
  });
  test('payer share too small to absorb: falls back to whole units', () => {
    // A's 1 share of 101 → A would go below zero if B..E all rounded up.
    const r = roundShares(10100, computeSplit(10100, 'shares', [{ personId: 'A', value: 1 }, ...['B', 'C', 'D', 'E'].map((p) => ({ personId: p, value: 25 }))]), 'A');
    expect(r.every((a) => a.amount >= 0 && a.amount % 100 === 0)).toBe(true);
    expect(sumOf(r)).toBe(10100);
  });
});

describe('interest', () => {
  const i = { rate: 200, period: 'month' as const, from: '2026-01-01' }; // 2% a month
  test('2% a month on ₹10,000: 30 days = ₹200, 45 days = ₹300', () => {
    expect(accrue([{ date: '2026-01-01', delta: 1000000 }], i, '2026-01-31')).toBe(20000);
    expect(accrue([{ date: '2026-01-01', delta: 1000000 }], i, '2026-02-15')).toBe(30000);
  });
  test('part repayment lowers the interest from that day', () => {
    // 10,000 for 30 days, then 5,000 for 30 days = 200 + 100
    expect(accrue([{ date: '2026-01-01', delta: 1000000 }, { date: '2026-01-31', delta: -500000 }], i, '2026-03-02')).toBe(30000);
  });
  test('nothing before the start date, nothing while nothing is owed', () => {
    expect(accrue([{ date: '2025-06-01', delta: 1000000 }], { ...i, from: '2026-01-01' }, '2026-01-31')).toBe(20000);
    expect(accrue([{ date: '2026-01-01', delta: -1000000 }], i, '2026-12-31')).toBe(0);
    expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59);
  });
  test('year rate: 12% a year for 365 days = 12%', () => {
    expect(accrue([{ date: '2026-01-01', delta: 1000000 }], { rate: 1200, period: 'year', from: '2026-01-01' }, '2027-01-01')).toBe(120000);
  });

  test('personal: repayment pays interest first, then the amount', () => {
    freshDb();
    R.savePerson({ name: 'Me', is_self: true });
    const b = R.savePerson({ name: 'B' });
    const id = R.saveLoan({ personId: b, type: 'lend', amount: 1000000, date: '2026-01-01', interest: i }, { isNew: true });
    const l = R.listLoans()[0];
    expect(l.interest_due).toBeGreaterThan(0);
    const due = l.interest_due;
    expect(() => R.addLoanPayment({ loanId: id, amount: 1000000 + due + 1, date: R.listLoans()[0].date })).toThrow();
    R.addLoanPayment({ loanId: id, amount: due + 100000, date: '2026-01-01' });
    const after = R.getLoan(id)!;
    expect(after.repaid).toBe(100000);
    expect(after.interest_due).toBeLessThan(due + 1);
    const kinds = R.loanPayments(id).map((p) => p.kind).sort();
    expect(kinds).toEqual(['interest', 'repayment']);
  });

  test('group: interest builds on what a member owes; settling with interest clears it', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const b = R.savePerson({ name: 'B' });
    const g = R.saveGroup({ name: 'G', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b], interest: i });
    R.saveTxn({ groupId: g, kind: 'expense', description: 'Rent', amount: 2000000, splitMode: 'equal', date: '2026-01-01',
      shares: buildShares([{ personId: me, amount: 2000000 }], computeSplit(2000000, 'equal', eq([me, b]))) }, { isNew: true });
    expect(R.groupInterest(g, '2026-01-31')).toEqual({ [b]: 20000 }); // B owes 10,000 for 30 days at 2%
    R.settleWithInterest({ groupId: g, from: b, to: me, amount: 1000000, interest: 20000, date: '2026-01-31' });
    expect(R.groupBalances(g)).toEqual({ [me]: 0, [b]: 0 });
    expect(R.groupInterest(g, '2026-01-31')).toEqual({});
    expect(R.customCategories()).not.toContain('interest');
    expect(R.verifyBalances()).toEqual([]);
  });

  test('interest settings survive a backup', async () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const b = R.savePerson({ name: 'B' });
    R.saveGroup({ name: 'G', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b], interest: i });
    R.saveLoan({ personId: b, type: 'lend', amount: 5000, date: '2026-01-01', interest: i }, { isNew: true });
    R.saveLoan({ personId: b, type: 'lend', amount: 5000, date: '2026-01-01' }, { isNew: true });
    const pkg = await parsePackage(JSON.stringify(buildPackage({ scope: 'full', includeContactInfo: true }, '1.0.0')));
    if (pkg === 'needs-password') throw new Error('unexpected');
    expect(pkg.payload.groups[0].interest).toEqual(i);
    expect(pkg.payload.loans.filter((l) => l.interest).length).toBe(1);
    expect(pkg.payload.loans.some((l) => 'interest' in l && !l.interest)).toBe(false); // omitted when off
  });
});

describe('reminders', () => {
  test('due personal and group amounts show once the date arrives; snooze hides until tomorrow', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const b = R.savePerson({ name: 'B' });
    R.saveLoan({ personId: b, type: 'lend', amount: 5000, date: '2026-01-01', dueDate: '2026-02-01' }, { isNew: true });
    const g = R.saveGroup({ name: 'G', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    R.saveTxn({ groupId: g, kind: 'expense', description: 'X', amount: 1000, splitMode: 'equal', date: '2026-01-01',
      shares: buildShares([{ personId: me, amount: 1000 }], computeSplit(1000, 'equal', eq([me, b]))) }, { isNew: true });
    R.setGroupDue(g, b, '2026-01-10');
    expect(R.dueReminders('2026-01-05')).toEqual([]);
    const d = R.dueReminders('2026-02-01');
    expect(d.map((x) => x.amount)).toEqual([500, 5000]);
    R.snoozeDue(d[0].key, '2026-02-01');
    expect(R.dueReminders('2026-02-01').length).toBe(1);
    expect(R.dueReminders('2026-02-02').length).toBe(2);
  });
});
