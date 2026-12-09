import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';
import { addFee, computeSplit, buildShares } from '../src/core/split';
import { periodOf, daysOf } from '../src/core/id';
import { formatMoney, currencySymbol, allCurrencies } from '../src/core/money';
import { rateInfo, lockRate, toCurrency, convert } from '../src/services/rates';
import { buildPackage, planImport, applyImport, defaultDecisions } from '../src/db/transfer';
import { parsePackage } from '../src/core/exchange';

const eq = (ids: string[]) => ids.map((personId) => ({ personId, value: 0 }));
const today = new Date().toISOString().slice(0, 10);
/** Saved daily rates for INR as the API gives them: 1 INR = x CODE. */
const seedRates = () => R.setSetting('fx:INR', JSON.stringify({ day: '2000-01-01', date: '2026-12-09', rates: { USD: 0.012, VND: 300 } }));

describe('ATM / bank fee', () => {
  const base = [{ personId: 'A', amount: 100000 }, { personId: 'B', amount: 200000 }];
  test('split like the expense', () => expect(addFee(base, 15000).map((a) => a.amount)).toEqual([105000, 210000]));
  test('only the payer', () => expect(addFee(base, 15000, 'B').map((a) => a.amount)).toEqual([100000, 215000]));
  test('payer not sharing still pays the fee', () => expect(addFee(base, 500, 'C').find((a) => a.personId === 'C')!.amount).toBe(500));
  test('rounded: whole units, total exact', () => {
    const r = addFee([{ personId: 'A', amount: 33400 }, { personId: 'B', amount: 33300 }, { personId: 'C', amount: 33300 }], 1000, null, { payer: 'A' });
    expect(r.reduce((s, a) => s + a.amount, 0)).toBe(101000);
    expect(r.every((a) => a.amount % 100 === 0)).toBe(true);
  });
});

describe('periods', () => {
  test('week is Monday–Sunday', () => expect(periodOf('week', 0, '2026-12-09')).toEqual({ from: '2026-12-07', to: '2026-12-13' }));
  test('previous month, leap February', () => expect(periodOf('month', -10, '2024-12-15')).toEqual({ from: '2024-02-01', to: '2024-02-29' }));
  test('day offset and day list', () => {
    expect(periodOf('day', -1, '2026-01-01')).toEqual({ from: '2025-12-31', to: '2025-12-31' });
    expect(daysOf('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('currencies & rates', () => {
  test('any currency formats', () => {
    expect(currencySymbol('VND')).toBe('₫');
    expect(formatMoney(100000000, 'VND')).toBe('₫1,000,000');
    expect(allCurrencies().length).toBeGreaterThan(100);
  });
  test('saved rates convert both ways; a locked rate wins', () => {
    freshDb(); seedRates();
    expect(rateInfo('USD', 'INR')!.rate).toBeCloseTo(83.333333, 4); // 1 / 0.012
    expect(rateInfo('INR', 'USD')!.rate).toBe(0.012);
    expect(rateInfo('USD', 'VND')).toBeNull(); // neither side's rates saved: never guesses
    expect(toCurrency(100000000, 'VND', 'INR')).toBe(333333); // ₫1,000,000 → ₹3,333.33
    lockRate('USD', 'INR', 83);
    expect(rateInfo('USD', 'INR')).toMatchObject({ rate: 83, source: 'locked' });
    lockRate('USD', 'INR', null);
    expect(rateInfo('USD', 'INR')!.source).toBe('cached');
    expect(convert(2000, 83.5)).toBe(167000);
  });
  test('Home totals across group currencies use the default currency', () => {
    freshDb(); seedRates();
    const me = R.savePerson({ name: 'Me', is_self: true }), b = R.savePerson({ name: 'B' });
    const usd = R.saveGroup({ name: 'NY', category: 'travel', icon: 'plane', color: '#2563EB', currency: 'USD', memberIds: [me, b] });
    R.saveTxn({ groupId: usd, kind: 'expense', description: 'Taxi', amount: 2000, splitMode: 'equal', date: today,
      shares: buildShares([{ personId: me, amount: 2000 }], computeSplit(2000, 'equal', eq([me, b]))) }, { isNew: true });
    expect(R.dashboard('INR').groupReceivable).toBe(83333); // $10 owed to me → ₹833.33
  });
});

describe('entries in another currency, fees, spends, exchange notes', () => {
  test('a VND expense with a fee is kept in the group currency and survives a backup', async () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true }), b = R.savePerson({ name: 'B' });
    const g = R.saveGroup({ name: 'Vietnam', category: 'travel', icon: 'plane', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    const base = computeSplit(330000, 'equal', eq([me, b]));
    const allocs = addFee(base, 15000, me);
    const t = R.saveTxn({ groupId: g, kind: 'expense', description: 'Dinner', amount: 345000, splitMode: 'equal', date: today,
      shares: buildShares([{ personId: me, amount: 345000 }], allocs), fx: { currency: 'VND', amount: 100000000, fee: 4500000, rate: 0.0033 }, fee: { amount: 15000, mode: 'payer' } }, { isNew: true });
    expect(R.groupBalances(g)[b]).toBe(-165000); // B pays half the dinner, none of the fee
    expect(R.fxLabel(R.getTxn(t)!.fx)).toBe('VND 10,45,000 @ 0.0033');
    R.saveExchange({ groupId: g, date: today, fromCur: 'INR', fromAmt: 5000000, toCur: 'VND', toAmt: 15000000000, location: 'Hanoi airport' });
    R.saveSpend({ date: today, amount: 12000, currency: 'INR', category: 'food', note: 'Coffee' });
    expect(R.spendIn(R.listSpends(today, today)[0], 'INR')).toBe(12000);
    expect(R.groupStats(g).spent).toBe(345000); // exchange note and spends are never in group totals

    const pkg = await parsePackage(JSON.stringify(buildPackage({ scope: 'full', includeContactInfo: true }, '1.0.0')));
    if (pkg === 'needs-password') throw new Error('unexpected');
    expect(pkg.payload.transactions[0].fee).toEqual({ amount: 15000, mode: 'payer' });
    expect(pkg.payload.exchanges?.length).toBe(1);
    expect(pkg.payload.spends?.length).toBe(1);

    freshDb(); R.savePerson({ name: 'Me', is_self: true });
    const plan = planImport(pkg);
    applyImport(plan, defaultDecisions(plan));
    expect(R.listSpends(today, today).length).toBe(1);
    const ng = R.listGroups()[0].id;
    expect(R.listExchanges(ng)[0].location).toBe('Hanoi airport');
    expect(R.groupTxns(ng)[0].fx?.currency).toBe('VND');
  });

  test('group backups leave out spends; files without new fields still import', async () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const g = R.saveGroup({ name: 'G', category: 'friends', icon: 'users', color: '#2563EB', currency: 'THB', memberIds: [me] });
    R.saveSpend({ date: today, amount: 100, currency: 'INR' });
    const pkg = buildPackage({ scope: 'group', groupId: g, includeContactInfo: false }, '1.0.0');
    expect('spends' in pkg.payload).toBe(false);
    expect('exchanges' in pkg.payload).toBe(false);
    expect(await parsePackage(JSON.stringify(pkg))).not.toBe('needs-password');
  });
});

describe('exchange chains & currency filter', () => {
  test('INR → USD → VND gives the real INR cost of a dong; filters by paid-in currency', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true }), b = R.savePerson({ name: 'B' });
    const g = R.saveGroup({ name: 'Trip', category: 'travel', icon: 'plane', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    // Noted out of order: USD→VND first, then the INR→USD that funded it.
    R.saveExchange({ groupId: g, date: today, fromCur: 'USD', fromAmt: 10000, toCur: 'VND', toAmt: 250000000 }); // $100 → ₫2,500,000
    R.saveExchange({ groupId: g, date: today, fromCur: 'INR', fromAmt: 850000, toCur: 'USD', toAmt: 10000 }); // ₹8,500 → $100
    const k = R.exchangeCosts(g);
    expect(k.get('USD')!.rate).toBeCloseTo(85);
    expect(k.get('VND')!.rate).toBeCloseTo(0.0034); // ₹8,500 / ₫2,500,000
    expect(k.get('VND')!.path).toEqual(['INR', 'USD', 'VND']);
    // A second, dearer USD buy averages in.
    R.saveExchange({ groupId: g, date: today, fromCur: 'INR', fromAmt: 900000, toCur: 'USD', toAmt: 10000 });
    expect(R.exchangeCosts(g).get('USD')!.rate).toBeCloseTo(87.5);

    const sh = (amt: number) => buildShares([{ personId: me, amount: amt }], computeSplit(amt, 'equal', eq([me, b])));
    R.saveTxn({ groupId: g, kind: 'expense', description: 'Hotel', amount: 340000, splitMode: 'equal', date: today, shares: sh(340000), fx: { currency: 'VND', amount: 100000000, rate: 0.0034 } }, { isNew: true });
    R.saveTxn({ groupId: g, kind: 'expense', description: 'Cab home', amount: 50000, splitMode: 'equal', date: today, shares: sh(50000) }, { isNew: true });
    expect(R.groupCurrencies(g)).toEqual(['INR', 'VND']);
    expect(R.listHistory({ groupId: g, currencies: ['VND'] }).map((r) => r.description)).toEqual(['Hotel']);
    expect(R.listHistory({ groupId: g, currencies: ['INR'] }).map((r) => r.description)).toEqual(['Cab home']);
  });
});
