import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';
import { buildPackage, planImport, applyImport, defaultDecisions } from '../src/db/transfer';
import { parsePackage } from '../src/core/exchange';

describe('things lent or borrowed', () => {
  test('lend, overdue, security for money, return, backup round trip', async () => {
    freshDb();
    R.savePerson({ name: 'Me', is_self: true });
    const ravi = R.savePerson({ name: 'Ravi' });
    const book = R.saveThing({ personId: ravi, direction: 'out', name: '  Sapiens  book ', date: '2026-01-01', dueDate: '2026-01-10' });
    expect(R.getThing(book)!.name).toBe('Sapiens book');
    expect(R.listThings()[0].overdue).toBe(true);
    expect(() => R.saveThing({ personId: ravi, direction: 'out', name: 'Drill', date: '2026-02-01', dueDate: '2026-01-01' })).toThrow('Return-by');

    // I lent ₹5,000 and keep Ravi's watch as security.
    const loan = R.saveLoan({ personId: ravi, type: 'lend', amount: 500000, date: '2026-01-05' }, { isNew: true });
    const watch = R.saveThing({ personId: ravi, direction: 'in', name: 'Watch', date: '2026-01-05', loanId: loan, value: 1500000 });
    expect(R.thingsOfLoan(loan).map((x) => x.id)).toEqual([watch]);
    expect(R.thingTotals()).toMatchObject({ lent: 1, held: 1, overdue: 1, returned: 0 });

    R.markThingReturned(book, '2026-01-12');
    expect(R.thingTotals()).toMatchObject({ lent: 0, held: 1, returned: 1 });
    expect(R.listThings().at(-1)!.id).toBe(book); // returned ones last
    expect(() => R.deletePerson(ravi)).toThrow(); // still has records

    // Group round-figures setting survives a backup, as do things and their money link.
    const g = R.saveGroup({ name: 'Flat', category: 'home', icon: 'home', color: '#2563EB', currency: 'INR', memberIds: [ravi], round: false });
    const pkg = await parsePackage(JSON.stringify(buildPackage({ scope: 'full', includeContactInfo: true }, '1.0.0')));
    if (pkg === 'needs-password') throw new Error('unexpected');
    expect(pkg.payload.things?.length).toBe(2);
    expect(pkg.payload.groups.find((x) => x.id === g)!.round).toBe(false);

    freshDb(); R.savePerson({ name: 'Me', is_self: true });
    const plan = planImport(pkg);
    applyImport(plan, defaultDecisions(plan));
    const back = R.listThings();
    expect(back.map((x) => x.name).sort()).toEqual(['Sapiens book', 'Watch']);
    expect(R.getLoan(back.find((x) => x.name === 'Watch')!.loan_id!)!.amount).toBe(500000);
    expect(R.listGroups()[0].round).toBe(false);

    // Deleting the money record keeps the thing (it is still with you), just unlinked.
    R.deleteLoan(back.find((x) => x.name === 'Watch')!.loan_id!);
    expect(R.listThings().find((x) => x.name === 'Watch')!.loan_id).toBeNull();
  });

  test('group backups never carry things', () => {
    freshDb();
    const me = R.savePerson({ name: 'Me', is_self: true }), b = R.savePerson({ name: 'B' });
    const g = R.saveGroup({ name: 'G', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b] });
    R.saveThing({ personId: b, direction: 'out', name: 'Tent', date: '2026-01-01' });
    expect(buildPackage({ scope: 'group', groupId: g, includeContactInfo: false }, '1.0.0').payload.things).toBeUndefined();
  });
});

describe('non-returnable money', () => {
  test('gave: closes the record, not counted as received; borrowed: let go; undo restores', () => {
    freshDb();
    R.savePerson({ name: 'Me', is_self: true });
    const ravi = R.savePerson({ name: 'Ravi' });
    const gave = R.saveLoan({ personId: ravi, type: 'lend', amount: 500000, date: '2026-01-01', interest: { rate: 200, period: 'month', from: '2026-01-01' } }, { isNew: true });
    R.addLoanPayment({ loanId: gave, amount: 100000, date: '2026-01-05' }); // first goes to interest, rest to the amount
    const before = R.getLoan(gave)!;
    const wid = R.markNonReturnable(gave, '2026-02-01');
    const l = R.getLoan(gave)!;
    expect(l.outstanding).toBe(0);
    expect(l.interest_due).toBe(0); // interest let go too
    expect(l.written_off).toBe(before.outstanding);
    const t = R.personalTotals();
    expect(t.receivable).toBe(0);
    expect(t.writtenOffOut).toBe(before.outstanding);
    expect(t.received).toBe(before.repaid); // only real money counts as received
    expect(() => R.markNonReturnable(gave)).toThrow('Nothing is left');

    R.deleteLoanPayment(wid); // undo
    expect(R.getLoan(gave)!.outstanding).toBe(before.outstanding);

    const took = R.saveLoan({ personId: ravi, type: 'borrow', amount: 20000, date: '2026-01-01' }, { isNew: true });
    R.markNonReturnable(took);
    expect(R.personalTotals()).toMatchObject({ payable: 0, writtenOffIn: 20000, paid: 0 });
  });
});
