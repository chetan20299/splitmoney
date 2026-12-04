import { parseAmount, formatMoney, toInput } from '../src/core/money';
import { apportion, computeSplit, settlementPlan, validateShares, netEffect, buildShares } from '../src/core/split';

const total = (xs: { amount: number }[]) => xs.reduce((a, b) => a + b.amount, 0);

describe('money', () => {
  test('parse', () => {
    expect(parseAmount('2000')).toBe(200000);
    expect(parseAmount('1,234.5')).toBe(123450);
    expect(parseAmount('0.01')).toBe(1);
    expect(parseAmount('₹ 10.99')).toBe(1099);
    expect(parseAmount('1.234')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
  test('format INR grouping', () => {
    expect(formatMoney(1234567890)).toBe('₹1,23,45,678.90');
    expect(formatMoney(50000)).toBe('₹500');
    expect(formatMoney(-150000)).toBe('−₹1,500');
    expect(formatMoney(100, 'USD', { sign: true })).toBe('+$1');
    expect(toInput(123450)).toBe('1234.50');
  });
});

describe('split engine', () => {
  test('spec example: A pays 2000 among A,B,C,D', () => {
    const allocs = computeSplit(200000, 'equal', ['A', 'B', 'C', 'D'].map((personId) => ({ personId, value: 0 })));
    expect(allocs.map((a) => a.amount)).toEqual([50000, 50000, 50000, 50000]);
    const net = netEffect('expense', buildShares([{ personId: 'A', amount: 200000 }], allocs));
    expect(net).toEqual({ A: 150000, B: -50000, C: -50000, D: -50000 });
  });

  test('selected participants only: C, D get nothing', () => {
    const allocs = computeSplit(200000, 'equal', [{ personId: 'A', value: 0 }, { personId: 'B', value: 0 }]);
    const net = netEffect('expense', buildShares([{ personId: 'A', amount: 200000 }], allocs));
    expect(net).toEqual({ A: 100000, B: -100000 });
    expect(net.C).toBeUndefined();
  });

  test('equal split with remainder never loses a paisa', () => {
    for (const [amt, n] of [[100, 3], [1, 2], [99999, 7], [1000001, 13]]) {
      const a = computeSplit(amt, 'equal', Array.from({ length: n }, (_, i) => ({ personId: 'p' + i, value: 0 })));
      expect(total(a)).toBe(amt);
      expect(Math.max(...a.map((x) => x.amount)) - Math.min(...a.map((x) => x.amount))).toBeLessThanOrEqual(1);
    }
  });

  test('exact / two-person unequal', () => {
    expect(computeSplit(1000, 'exact', [{ personId: 'A', value: 300 }, { personId: 'B', value: 700 }]).map((a) => a.amount)).toEqual([300, 700]);
    expect(() => computeSplit(1000, 'exact', [{ personId: 'A', value: 300 }, { personId: 'B', value: 600 }])).toThrow();
  });

  test('percent', () => {
    const a = computeSplit(100000, 'percent', [{ personId: 'A', value: 3333 }, { personId: 'B', value: 3333 }, { personId: 'C', value: 3334 }]);
    expect(total(a)).toBe(100000);
    expect(() => computeSplit(100, 'percent', [{ personId: 'A', value: 5000 }])).toThrow(/100%/);
  });

  test('shares', () => {
    const a = computeSplit(90000, 'shares', [{ personId: 'A', value: 2 }, { personId: 'B', value: 1 }]);
    expect(a.map((x) => x.amount)).toEqual([60000, 30000]);
  });

  test('apportion is exact for huge amounts', () => {
    const a = apportion(999999999999, [3333, 3333, 3334]);
    expect(a.reduce((x, y) => x + y, 0)).toBe(999999999999);
  });

  test('multiple payers', () => {
    const allocs = computeSplit(300000, 'equal', ['A', 'B', 'C'].map((personId) => ({ personId, value: 0 })));
    const shares = buildShares([{ personId: 'A', amount: 200000 }, { personId: 'B', amount: 100000 }], allocs);
    expect(validateShares('expense', 300000, shares)).toBeNull();
    expect(netEffect('expense', shares)).toEqual({ A: 100000, B: 0, C: -100000 });
  });

  test('refund reverses', () => {
    const shares = buildShares([{ personId: 'A', amount: 40000 }], computeSplit(40000, 'equal', [{ personId: 'A', value: 0 }, { personId: 'B', value: 0 }]));
    expect(netEffect('refund', shares)).toEqual({ A: -20000, B: 20000 });
  });

  test('settlement validation', () => {
    expect(validateShares('settlement', 500, [{ personId: 'B', paid: 500, owed: 0 }, { personId: 'A', paid: 0, owed: 500 }])).toBeNull();
    expect(validateShares('settlement', 500, [{ personId: 'A', paid: 500, owed: 500 }])).not.toBeNull();
    expect(validateShares('expense', 500, [{ personId: 'A', paid: 400, owed: 500 }])).toMatch(/Payments/);
  });

  test('settlement plan clears all balances', () => {
    const bal = { A: 150000, B: -50000, C: -50000, D: -50000 };
    const plan = settlementPlan(bal);
    expect(plan).toHaveLength(3);
    const after = { ...bal } as Record<string, number>;
    for (const t of plan) { after[t.from] += t.amount; after[t.to] -= t.amount; }
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });

  test('randomised: group always nets to zero', () => {
    let seed = 42;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
    const people = ['A', 'B', 'C', 'D', 'E', 'F'];
    const bal: Record<string, number> = {};
    for (let i = 0; i < 500; i++) {
      const amt = 1 + rnd(1_000_000);
      const parts = people.filter(() => rnd(2)).map((personId) => ({ personId, value: 1 + rnd(5) }));
      if (!parts.length) continue;
      const mode = (['equal', 'shares'] as const)[rnd(2)];
      const shares = buildShares([{ personId: people[rnd(6)], amount: amt }], computeSplit(amt, mode, parts));
      expect(validateShares('expense', amt, shares)).toBeNull();
      for (const [k, v] of Object.entries(netEffect('expense', shares))) bal[k] = (bal[k] ?? 0) + v;
    }
    expect(Object.values(bal).reduce((a, b) => a + b, 0)).toBe(0);
  });
});
