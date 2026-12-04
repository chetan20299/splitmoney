import { freshDb } from './nodeDb';
import * as R from '../src/db/repo';

// Trigger-maintained balances must always equal a full recomputation.
afterEach(() => { try { expect(R.verifyBalances()).toEqual([]); } catch (e) { if (!String(e).includes('not initialised')) throw e; } });
import { buildPackage, planImport, applyImport, defaultDecisions } from '../src/db/transfer';
import { parsePackage, encryptPackage, ImportError, checksumOf, toCsv } from '../src/core/exchange';
import { computeSplit, buildShares } from '../src/core/split';

const eq = (ids: string[], amt: number) => computeSplit(amt, 'equal', ids.map((personId) => ({ personId, value: 0 })));
const expense = (groupId: string, payer: string, amount: number, ids: string[]) =>
  R.saveTxn({ groupId, kind: 'expense', description: 'Exp', amount, splitMode: 'equal', date: '2026-10-05', shares: buildShares([{ personId: payer, amount }], eq(ids, amount)) }, { isNew: true });

/** Device A: Friends, Travel, Family + a personal loan. Returns JSON of Travel export. */
function deviceA() {
  freshDb();
  const me = R.savePerson({ name: 'Chetan', is_self: true });
  const b = R.savePerson({ name: 'Bhavin', phone: '+91 99999 11111' });
  const c = R.savePerson({ name: 'Charu' });
  const friends = R.saveGroup({ name: 'Friends', category: 'friends', icon: 'users', color: '#2563EB', currency: 'INR', memberIds: [me, b, c] });
  const travel = R.saveGroup({ name: 'Travel', category: 'travel', icon: 'plane', color: '#059669', currency: 'INR', memberIds: [me, b] });
  const family = R.saveGroup({ name: 'Family', category: 'family', icon: 'home', color: '#D97706', currency: 'INR', memberIds: [me, c] });
  expense(friends, me, 90000, [me, b, c]);
  expense(travel, me, 200000, [me, b]);
  expense(travel, b, 50000, [me, b]);
  R.recordSettlement({ groupId: travel, from: b, to: me, amount: 25000, date: '2026-10-06' });
  expense(family, c, 30000, [me, c]);
  R.saveLoan({ personId: b, type: 'lend', amount: 1000000, date: '2026-01-01' }, { isNew: true });
  return { me, b, c, friends, travel, family };
}

describe('group export isolation', () => {
  test('exporting Travel includes only Travel and no personal records or contact info', () => {
    const a = deviceA();
    const pkg = buildPackage({ scope: 'group', groupId: a.travel, includeContactInfo: false }, '1.0.0');
    expect(pkg.payload.groups.map((g) => g.name)).toEqual(['Travel']);
    expect(pkg.payload.people.map((p) => p.name).sort()).toEqual(['Bhavin', 'Chetan']);
    expect(pkg.payload.transactions).toHaveLength(3);
    expect(pkg.payload.loans).toHaveLength(0);
    expect(pkg.payload.people.every((p) => p.phone === null)).toBe(true);
    expect(pkg.checksum).toBe(checksumOf(pkg.payload));
  });
});

async function roundTrip(setupB: () => void) {
  const a = deviceA();
  const json = JSON.stringify(buildPackage({ scope: 'group', groupId: a.travel, includeContactInfo: true }, '1.0.0'));
  setupB();
  const pkg = await parsePackage(json);
  if (pkg === 'needs-password') throw new Error();
  return { a, pkg, json };
}

describe('group import', () => {
  test('clean install: imports members, transactions, balances', async () => {
    const { a, pkg } = await roundTrip(() => { freshDb(); R.savePerson({ name: 'Bhavin', is_self: true }); });
    const plan = planImport(pkg);
    expect(plan.groups[0]).toMatchObject({ txnCount: 3, totalExpenses: 250000, totalSettlements: 25000, existing: null });
    const res = applyImport(plan, defaultDecisions(plan));
    expect(res).toMatchObject({ txnsAdded: 3, peopleAdded: 2 });
    expect(R.listGroups().map((g) => g.name)).toEqual(['Travel']);
    const bal = R.groupBalances(a.travel);
    expect(bal[a.me]).toBe(50000); // 200000/2 - 50000/2 - 25000
    expect(Object.values(bal).reduce((x, y) => x + y, 0)).toBe(0);
    expect(R.listLoans()).toHaveLength(0);
  });

  test('identity link: sender\'s "Bhavin" mapped to my own profile', async () => {
    let myId = '';
    const { a, pkg } = await roundTrip(() => { freshDb(); myId = R.savePerson({ name: 'Bhavin', is_self: true }); });
    const plan = planImport(pkg);
    expect(plan.people.find((p) => p.person.id === a.b)!.nameMatches.map((x) => x.id)).toEqual([myId]);
    const dec = defaultDecisions(plan);
    expect(dec.personLinks[a.b]).toBeNull(); // never auto-merged by name
    dec.personLinks[a.b] = myId;
    applyImport(plan, dec);
    expect(R.groupBalances(a.travel)[myId]).toBe(-50000);
    expect(R.dashboard().payable).toBe(50000);
  });

  test('same-name group on receiver is untouched; existing groups unaffected', async () => {
    let other = '';
    const { pkg } = await roundTrip(() => {
      freshDb();
      const me = R.savePerson({ name: 'Me', is_self: true });
      const x = R.savePerson({ name: 'X' });
      other = R.saveGroup({ name: 'Travel', category: 'travel', icon: 'plane', color: '#059669', currency: 'INR', memberIds: [me, x] });
      expense(other, me, 1000, [me, x]);
    });
    const before = R.groupBalances(other);
    const plan = planImport(pkg);
    expect(plan.groups[0].existing).toBeNull();
    expect(plan.groups[0].sameNameGroups).toHaveLength(1);
    applyImport(plan, defaultDecisions(plan));
    expect(R.listGroups()).toHaveLength(2);
    expect(R.groupBalances(other)).toEqual(before);
    expect(R.groupMembers(other)).toHaveLength(2);
  });

  test('importing the same file twice: merge detects duplicates, no double balances', async () => {
    const { a, pkg } = await roundTrip(() => { freshDb(); R.savePerson({ name: 'Me', is_self: true }); });
    let plan = planImport(pkg);
    applyImport(plan, defaultDecisions(plan));
    const before = R.groupBalances(a.travel);
    plan = planImport(pkg);
    expect(plan.previousImport).not.toBeNull();
    expect(plan.groups[0].existing?.id).toBe(a.travel);
    expect(plan.groups[0].merge).toEqual({ newTxns: 0, duplicates: 3, conflicts: 0 });
    const res = applyImport(plan, defaultDecisions(plan));
    expect(res).toMatchObject({ txnsAdded: 0, duplicatesSkipped: 3 });
    expect(R.groupBalances(a.travel)).toEqual(before);
  });

  test('new mode refused on conflict (no silent overwrite)', async () => {
    const { pkg } = await roundTrip(() => { freshDb(); R.savePerson({ name: 'Me', is_self: true }); });
    let plan = planImport(pkg);
    applyImport(plan, defaultDecisions(plan));
    plan = planImport(pkg);
    expect(() => applyImport(plan, { ...defaultDecisions(plan), groupModes: { [pkg.payload.groups[0].id]: 'new' } })).toThrow(ImportError);
  });

  test('merge brings only new records from an updated export', async () => {
    const a = deviceA();
    const first = buildPackage({ scope: 'group', groupId: a.travel, includeContactInfo: false }, '1');
    expense(a.travel, a.b, 10000, [a.me, a.b]);
    const second = buildPackage({ scope: 'group', groupId: a.travel, includeContactInfo: false }, '1');
    freshDb(); R.savePerson({ name: 'Me', is_self: true });
    let plan = planImport(first); applyImport(plan, defaultDecisions(plan));
    plan = planImport(second);
    expect(plan.groups[0].merge).toEqual({ newTxns: 1, duplicates: 3, conflicts: 0 });
    expect(applyImport(plan, defaultDecisions(plan)).txnsAdded).toBe(1);
    expect(R.groupStats(a.travel).count).toBe(4);
  });

  test('copy mode: new local ids, source refs preserved, original untouched', async () => {
    const { a, pkg } = await roundTrip(() => { freshDb(); R.savePerson({ name: 'Me', is_self: true }); });
    let plan = planImport(pkg); applyImport(plan, defaultDecisions(plan));
    plan = planImport(pkg);
    const res = applyImport(plan, { ...defaultDecisions(plan), groupModes: { [a.travel]: 'copy' } });
    const copyId = res.groups[0].localId;
    expect(copyId).not.toBe(a.travel);
    expect(R.getGroup(copyId)!.source_group_id).toBe(a.travel);
    expect(R.groupStats(copyId).count).toBe(3);
    expect(R.groupTxns(copyId).filter((t) => t.source_id != null)).toHaveLength(3);
    expect(R.groupStats(a.travel).count).toBe(3);
  });

  test('scoped import never touches unrelated groups or loans on receiver', async () => {
    let fam = '', loan = '';
    const { pkg } = await roundTrip(() => {
      freshDb();
      const me = R.savePerson({ name: 'Me', is_self: true });
      const z = R.savePerson({ name: 'Z' });
      fam = R.saveGroup({ name: 'Family', category: 'family', icon: 'home', color: '#D97706', currency: 'INR', memberIds: [me, z] });
      expense(fam, z, 7000, [me, z]);
      loan = R.saveLoan({ personId: z, type: 'borrow', amount: 999, date: '2026-01-01' }, { isNew: true });
    });
    const famBefore = R.groupBalances(fam);
    const plan = planImport(pkg); applyImport(plan, defaultDecisions(plan));
    expect(R.groupBalances(fam)).toEqual(famBefore);
    expect(R.listLoans().map((l) => l.id)).toEqual([loan]);
  });
});

describe('import validation', () => {
  const base = async () => JSON.parse((await roundTrip(() => freshDb())).json);
  const expectReject = async (mut: (o: any) => void, re: RegExp) => {
    const o = await base();
    mut(o);
    await expect(parsePackage(JSON.stringify(o))).rejects.toThrow(re);
  };
  test('corrupted JSON', async () => { await expect(parsePackage('{"app":"Split')).rejects.toThrow(/not a valid/); });
  test('wrong app', async () => expectReject((o) => (o.app = 'Other'), /not created by SplitMoney/));
  test('unsupported version', async () => expectReject((o) => (o.formatVersion = 99), /Unsupported/));
  test('tampered amount fails checksum', async () => expectReject((o) => (o.payload.transactions[0].amount += 1), /Integrity/));
  test('incomplete data (missing field)', async () => expectReject((o) => delete o.payload.transactions[0].date, /invalid/));
  test('unknown/injected field rejected', async () => expectReject((o) => (o.payload.groups[0].evil = 1), /invalid/));
  test('allocations not matching total (checksum recomputed)', async () => {
    const o = await base();
    o.payload.shares[0].owed += 100;
    o.checksum = checksumOf(o.payload);
    await expect(parsePackage(JSON.stringify(o))).rejects.toThrow(/add up/);
  });
  test('participant not a member', async () => {
    const o = await base();
    o.payload.members = o.payload.members.slice(1);
    o.checksum = checksumOf(o.payload);
    await expect(parsePackage(JSON.stringify(o))).rejects.toThrow(/member|missing/);
  });
  test('duplicate transaction ids', async () => {
    const o = await base();
    o.payload.transactions[1].id = o.payload.transactions[0].id;
    o.checksum = checksumOf(o.payload);
    await expect(parsePackage(JSON.stringify(o))).rejects.toThrow(/Duplicate/);
  });
  test('invalid date', async () => expectReject((o) => (o.payload.transactions[0].date = '2026-02-30'), /invalid/));
  test('oversized', async () => { await expect(parsePackage(' '.repeat(26 * 1024 * 1024))).rejects.toThrow(/too large/); });

  test('failed write rolls back everything', async () => {
    const { pkg } = await roundTrip(() => { freshDb(); R.savePerson({ name: 'Me', is_self: true }); });
    const plan = planImport(pkg);
    const dec = defaultDecisions(plan);
    dec.personLinks[pkg.payload.people[0].id] = 'does-not-exist';
    expect(() => applyImport(plan, dec)).toThrow();
    expect(R.listGroups()).toHaveLength(0);
    expect(R.listPeople()).toHaveLength(1);
  });
});

describe('encryption + full backup', () => {
  test('password-protected export round trip', async () => {
    const a = deviceA();
    const json = JSON.stringify(buildPackage({ scope: 'full', includeContactInfo: true }, '1.0.0'));
    const enc = await encryptPackage(json, 'secret123');
    expect(enc).not.toContain('Bhavin');
    expect(await parsePackage(enc)).toBe('needs-password');
    await expect(parsePackage(enc, 'wrong-pass')).rejects.toThrow(/Wrong password/);
    const pkg = await parsePackage(enc, 'secret123');
    if (pkg === 'needs-password') throw new Error();
    // restore onto a fresh device: owner auto-links to new owner profile, everything restored
    freshDb();
    const me = R.savePerson({ name: 'Chetan', is_self: true });
    const plan = planImport(pkg);
    const res = applyImport(plan, defaultDecisions(plan));
    expect(res.groups).toHaveLength(3);
    expect(res.loansAdded).toBe(1);
    expect(R.listPeople()).toHaveLength(3);
    expect(R.groupBalances(a.travel)[me]).toBe(50000);
    expect(R.personalTotals().receivable).toBe(1000000);
    // restoring again adds nothing
    const again = planImport(pkg);
    const r2 = applyImport(again, defaultDecisions(again));
    expect(r2).toMatchObject({ txnsAdded: 0, loansAdded: 0, paymentsAdded: 0 });
  }, 30000);
});

test('csv escapes and guards formulas', () => {
  expect(toCsv([['a,b', '=1+1', 'x"y', 5]])).toBe('"a,b",\'=1+1,"x""y",5');
});
