// Data saved by released versions must keep loading after every update.
// Records are stored as tuples by column position, so a shipped table's columns may only ever be appended to.
import { SCHEMA, _codec } from '../src/db/store';

// Frozen layout of v1.0.0 (first release). Never edit these lists; add new columns to SCHEMA only, at the end.
const V1: Record<string, readonly string[]> = {
  people: ['id', 'name', 'phone', 'notes', 'image_uri', 'is_self', 'source_id', 'created_at', 'updated_at'],
  groups: ['id', 'name', 'description', 'category', 'icon', 'color', 'currency', 'archived', 'source_group_id', 'created_at', 'updated_at', 'mem'],
  transactions: ['id', 'group_id', 'kind', 'description', 'notes', 'amount', 'split_mode', 'category', 'payment_method', 'date', 'status', 'source_id', 'created_at', 'updated_at', 'shr'],
  loans: ['id', 'person_id', 'direction', 'type', 'label', 'amount', 'date', 'due_date', 'description', 'notes', 'payment_method', 'source_id', 'created_at', 'updated_at'],
  loan_payments: ['id', 'loan_id', 'kind', 'amount', 'date', 'note', 'payment_method', 'created_at'],
  attachments: ['id', 'owner_type', 'owner_id', 'uri', 'created_at'],
  audit_log: ['id', 'entity', 'entity_id', 'action', 'snapshot', 'at'],
  import_history: ['id', 'checksum', 'scope', 'source_group_id', 'local_group_id', 'mode', 'summary', 'at'],
  export_history: ['id', 'scope', 'group_id', 'format', 'file_name', 'at'],
  settings: ['key', 'value'],
};

test('every v1 table still exists with its columns in the same positions (append-only)', () => {
  for (const [t, cols] of Object.entries(V1)) {
    expect(SCHEMA).toHaveProperty(t);
    expect((SCHEMA as any)[t].slice(0, cols.length)).toEqual(cols);
  }
});

test('a record saved by v1 decodes to the same values with today\'s code', () => {
  // Exactly what v1 wrote to IndexedDB for a transaction (trailing nulls dropped).
  const v1Tuple = ['t1', 'g1', 'expense', 'Dinner', null, 120000, 'equal', 'food', null, '2026-12-03', 'active', null, '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z', [['p1', 120000, 60000], ['p2', 0, 60000]]];
  const r = _codec.dec('transactions', v1Tuple);
  expect(r).toMatchObject({ id: 't1', group_id: 'g1', kind: 'expense', description: 'Dinner', amount: 120000, split_mode: 'equal', category: 'food', date: '2026-12-03', status: 'active' });
  expect(_codec.enc('transactions', r)).toEqual(v1Tuple);
});
