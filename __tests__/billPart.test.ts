import { billPart, computeSplit, buildShares, netEffect } from '../src/core/split';

describe('bill shared with people outside the group', () => {
  test('A and B go out with C: ₹900 for 3 → group records ₹600, A pays, B owes A ₹300', () => {
    const r = billPart(90000, 3, 2);
    expect(r).toEqual({ perHead: 30000, ours: 60000, others: 30000 });
    const allocs = computeSplit(r.ours, 'equal', [{ personId: 'A', value: 0 }, { personId: 'B', value: 0 }]);
    const net = netEffect('expense', buildShares([{ personId: 'A', amount: r.ours }], allocs));
    expect(net).toEqual({ A: 30000, B: -30000 }); // settle between A and B only
  });
  test('uneven totals never lose a paisa', () => {
    for (const [t, n, k] of [[100000, 3, 2], [1, 2, 1], [99999, 7, 3], [12345678, 9, 8]]) {
      const r = billPart(t, n, k);
      expect(r.ours + r.others).toBe(t);
      expect(Math.abs(r.ours - (t * k) / n)).toBeLessThanOrEqual(1);
    }
  });
  test('extra guest counted as a share: B brings 1 → 3 heads of 5', () => {
    expect(billPart(150000, 5, 3).ours).toBe(90000);
  });
  test('rejects impossible counts', () => {
    expect(() => billPart(90000, 2, 2)).toThrow();
    expect(() => billPart(90000, 3, 0)).toThrow();
    expect(() => billPart(0, 3, 2)).toThrow();
  });
});
