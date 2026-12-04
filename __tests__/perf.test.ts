/**
 * Scale test (opt-in: PERF=1 npx jest __tests__/perf.test.ts).
 * 100 people, 100 groups, then 50k and 100k transactions. Measures the queries every screen runs.
 * Timings are from node:sqlite on the dev machine; phones are slower (expect roughly 3–6x).
 */
import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';
import { tx, put } from '../src/db/store';
import { buildPackage } from '../src/db/transfer';
import { checksumOf } from '../src/core/exchange';

const run = process.env.PERF ? describe : describe.skip;

run.each([50_000, 100_000])('scale: %i transactions', (N) => {
  test('queries stay responsive and balances net to zero', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const people = [me, ...Array.from({ length: 99 }, (_, i) => R.savePerson({ name: `Person ${i}` }))];
    const groups = Array.from({ length: 100 }, (_, g) =>
      R.saveGroup({ name: `Group ${g}`, category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, ...people.slice(1 + (g % 90), 1 + (g % 90) + 5)] }));
    const t0 = Date.now();
    tx(() => {
      for (let i = 0; i < N; i++) {
        const g = groups[i % 100];
        const members = R.groupMembers(g).map((m) => m.id);
        const amount = 100 + (i % 10000);
        const ids = members.slice(0, 2 + (i % 4));
        const base = Math.floor(amount / ids.length);
        let rem = amount - base * ids.length;
        const id = `t${i}`;
        put('transactions', {
          id, group_id: g, kind: 'expense', description: 'Item', notes: null, amount, split_mode: 'equal', category: null, payment_method: null,
          date: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, status: 'active', source_id: null,
          created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
          shr: ids.map((pid, k) => ({ personId: pid, paid: k === 0 ? amount : 0, owed: base + (rem-- > 0 ? 1 : 0), input: null })),
        });
      }
    });
    const insertMs = Date.now() - t0;
    const time = (label: string, fn: () => unknown) => { const s = Date.now(); fn(); const ms = Date.now() - s; console.log(`[${N}] ${label}: ${ms} ms`); return ms; };
    time('insert all', () => {});
    console.log(`[${N}] insert: ${insertMs} ms`);
    time('dashboard', () => R.dashboard());
    time('groups list', () => R.listGroups());
    time('history page 1', () => R.listHistory({}, 50, 0));
    time('history filtered (group+month)', () => R.listHistory({ groupId: groups[3], from: '2026-03-01', to: '2026-03-31' }, 50, 0));
    time('history search', () => R.listHistory({ q: 'Group 7' }, 50, 0));
    time('group balances', () => R.groupBalances(groups[5]));
    const exportMs = time('full export + checksum', () => checksumOf(buildPackage({ scope: 'full', includeContactInfo: false }, '1').payload));
    for (const g of groups.slice(0, 10)) expect(Object.values(R.groupBalances(g)).reduce((a, b) => a + b, 0)).toBe(0);
    expect(R.listHistory({}, 50, 0)).toHaveLength(50);
    expect(exportMs).toBeLessThan(60_000);
  }, 600_000);
});
