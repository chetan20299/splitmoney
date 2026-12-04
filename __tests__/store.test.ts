import { freshDb } from './nodeDb';
import * as S from '../src/db/store';
import * as R from '../src/db/repo';
import { computeSplit, buildShares } from '../src/core/split';

describe('local store', () => {
  test('compact tuple encoding round-trips every table shape', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true });
    const b = R.savePerson({ name: 'B', phone: '+91 99999 11111' });
    const g = R.saveGroup({ name: 'Trip', category: 'travel', icon: 'plane', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    R.saveTxn({ groupId: g, kind: 'expense', description: 'Fuel', amount: 1001, splitMode: 'equal', date: '2026-11-01',
      shares: buildShares([{ personId: me, amount: 1001 }], computeSplit(1001, 'equal', [me, b].map((personId) => ({ personId, value: 0 })))) }, { isNew: true });
    for (const t of ['people', 'groups', 'transactions'] as const) for (const r of S.all(t)) {
      const tuple = S._codec.enc(t, r);
      expect(tuple[tuple.length - 1]).not.toBeNull(); // trailing nulls are dropped
      expect(S._codec.dec(t, JSON.parse(JSON.stringify(tuple)))).toEqual(r);
    }
  });

  test('failed transaction rolls back every change, nested failure only its own part', () => {
    freshDb();
    R.savePerson({ name: 'Me', is_self: true });
    const before = S.all('people').length;
    expect(() => S.tx(() => { R.savePerson({ name: 'X' }); throw new Error('boom'); })).toThrow('boom');
    expect(S.all('people')).toHaveLength(before);
    S.tx(() => {
      R.savePerson({ name: 'Kept' });
      try { S.tx(() => { R.savePerson({ name: 'Dropped' }); throw new Error('inner'); }); } catch {}
    });
    expect(S.all<{ name: string }>('people').map((p) => p.name).sort()).toEqual(['Kept', 'Me']);
  });
});
