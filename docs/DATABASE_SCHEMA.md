# Database schema (IndexedDB)

Database `splitmoney` (IndexedDB, version 1), one object store per table, out-of-line keys. Implementation: `src/db/store.ts`.

At start-up every store is loaded into memory (`Map` per table); all reads are synchronous. Writes go through `put` / `del`; `tx(fn)` makes a group of writes all-or-nothing (undo log, nestable) and the changed records are written to IndexedDB in one readwrite transaction after commit. Another open tab is told to reload (BroadcastChannel) so it never writes over newer data. `navigator.storage.persist()` is requested so the browser does not evict the data.

## Record format

Each record is stored as a **tuple** in the column order below (no repeated key names); trailing `null`s are dropped. Column lists are append-only: never reorder or remove a column of a shipped table.

| Store | Key | Columns |
|---|---|---|
| `people` | id | id, name, phone, notes, image_uri, is_self, source_id, created_at, updated_at |
| `groups` | id | id, name, description, category, icon, color, currency, archived, source_group_id, created_at, updated_at, **mem** `[[person_id, joined_at], …]` |
| `transactions` | id | id, group_id, kind, description, notes, amount, split_mode, category, payment_method, date, status, source_id, created_at, updated_at, **shr** `[[personId, paid, owed, input?], …]` |
| `loans` | id | id, person_id, direction, type, label, amount, date, due_date, description, notes, payment_method, source_id, created_at, updated_at |
| `loan_payments` | id | id, loan_id, kind, amount, date, note, payment_method, created_at |
| `attachments` | id | id, owner_type, owner_id, uri (image data URL, resized JPEG), created_at |
| `audit_log` | id (number) | id, entity, entity_id, action, snapshot (JSON), at |
| `import_history` | id | id, checksum, scope, source_group_id, local_group_id, mode, summary, at |
| `export_history` | id | id, scope, group_id, format, file_name, at |
| `settings` | key | key, value |

Amounts are integers in the currency's minor unit (paise/cents). Dates are `YYYY-MM-DD`, timestamps ISO-8601.

## Derived data (not stored)

`src/db/repo.ts` builds indexes lazily and rebuilds them after any write: transactions by group, per-(group, person) balances from active transactions (refunds reverse sign), payments and repaid totals per loan, and the merged timeline. Balances therefore always equal a full recomputation; `verifyBalances()` checks every group nets to zero.

## Rules enforced in code

Former SQL constraints live in `repo.ts` / `transfer.ts`: one owner profile; positive amounts; valid kinds, split modes and categories; participants must be group members; a member with transactions cannot be removed; a person with records cannot be deleted; repayments cannot exceed the outstanding amount; deleting a transaction or group removes its attachments; imports are atomic and must leave every group netting to zero.
