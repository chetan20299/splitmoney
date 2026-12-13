import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';
import { computeSplit, buildShares } from '../src/core/split';
import { buildPackage, planImport, applyImport, defaultDecisions } from '../src/db/transfer';
import { parsePackage } from '../src/core/exchange';

const today = new Date().toISOString().slice(0, 10);

describe('hidden groups', () => {
  test('hidden group entries show only inside the group; PIN; backup keeps it hidden', async () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true }), b = R.savePerson({ name: 'B' });
    const mk = (name: string) => R.saveGroup({ name, category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    const open = mk('Trip'), secret = mk('Surprise party');
    const add = (g: string, amt: number) => R.saveTxn({ groupId: g, kind: 'expense', description: 'X', amount: amt, splitMode: 'equal', date: today,
      shares: buildShares([{ personId: me, amount: amt }], computeSplit(amt, 'equal', [{ personId: me, value: 0 }, { personId: b, value: 0 }])) }, { isNew: true });
    add(open, 1000); add(secret, 5000);
    R.setGroupDue(secret, b, today);

    R.setGroupHidden(secret, true);
    expect(R.listGroups().map((g) => g.name)).toEqual(['Trip']);
    expect(R.listGroups(false, -1, true).map((g) => g.name)).toEqual(['Surprise party']);
    expect(R.dashboard('INR').totalExpenses).toBe(1000);
    expect(R.dashboard('INR').groupReceivable).toBe(500);
    expect(R.listHistory().length).toBe(1);
    expect(R.listHistory({ groupId: secret }).length).toBe(1); // still there inside the group
    expect(R.personGroupBalances(b).map((x) => x.name)).toEqual(['Trip']);
    expect(R.listPeopleWithBalances().find((p) => p.id === b)!.group_balance).toBe(-500);
    expect(R.dueReminders(today).length).toBe(0);

    expect(R.hasHiddenPin()).toBe(false);
    R.setHiddenPin('4321');
    expect(R.checkHiddenPin('4321')).toBe(true);
    expect(R.checkHiddenPin('1234')).toBe(false);
    expect(() => R.setHiddenPin('12a4')).toThrow();

    const pkg = await parsePackage(JSON.stringify(buildPackage({ scope: 'full', includeContactInfo: true }, '1.0.0')));
    if (pkg === 'needs-password') throw new Error('unexpected');
    expect(JSON.stringify(pkg)).not.toContain('hiddenPin'); // the PIN never leaves the device
    freshDb(); R.savePerson({ name: 'Me', is_self: true });
    const plan = planImport(pkg);
    applyImport(plan, defaultDecisions(plan));
    expect(R.listGroups(false, -1, true).map((g) => g.name)).toEqual(['Surprise party']);

    R.setGroupHidden(R.listGroups(false, -1, true)[0].id, false);
    expect(R.listGroups().length).toBe(2);
  });
});
