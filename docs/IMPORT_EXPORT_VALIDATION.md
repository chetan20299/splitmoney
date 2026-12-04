# Import / export format and validation

## Package (format version 1)

```json
{
  "app": "SplitMoney",
  "formatVersion": 1,
  "appVersion": "1.0.0",
  "exportedAt": "2026-12-03T10:00:00.000Z",
  "scope": "group" | "full",
  "includesContactInfo": false,
  "payload": { "people": [], "groups": [], "members": [], "transactions": [], "shares": [], "loans": [], "loanPayments": [] },
  "checksum": "<sha256 hex of canonical JSON of payload>"
}
```

Canonical JSON = keys sorted at every level. Encrypted variant: `{ app, formatVersion, encrypted: true, kdf: {pbkdf2-sha256, iterations, salt}, cipher: {aes-256-gcm, nonce}, data }` wrapping the same package. No passwords, device information or secrets are written.

## Validation order (`parsePackage`, `validatePayload`)

1. Size ≤ 25 MB · 2. valid JSON · 3. `app == "SplitMoney"` · 4. supported `formatVersion` · 5. decrypt (wrong password → clear error) · 6. Zod **strict** schema (unknown fields rejected; ids `[A-Za-z0-9_-]{1,64}`; text length caps; ISO dates; YYYY-MM-DD real calendar dates; integer non-negative money ≤ 1e13; supported currency; enums) · 7. checksum · 8. unique ids per entity · 9. group scope has exactly one group and no personal records · 10. members reference existing group/person · 11. shares reference existing transactions and **members of that transaction's group** · 12. Σpaid = Σowed = amount per transaction; settlement shape · 13. loans reference people; repayments ≤ loan amount · 14. at most one owner profile.

Every failure stops before any write with a human-readable reason.

## Planning & conflicts (`planImport`)

For each incoming group: match an existing group by original id or `source_group_id` (never by name). Preview shows members, transaction count, total expenses, settlements, outstanding balances, date range, and for matches: new / duplicate / conflicting counts. A previous import of the same checksum is flagged.

Choices per conflicting group: **Merge new records** (default), **Import as separate copy** (new local ids, `source_*` references kept), **Don't import**. A same-name group with a different id is reported and left untouched. "New" over an existing id is refused — no silent overwrite.

People are matched only by identical id (same record round-tripping) or an **explicit** choice in "Who's who" (*This is me* / *Same as X*). Same name alone never merges identities. Restoring your own full backup pre-selects owner → owner.

## Apply (`applyImport`) — atomic

Single SQLite transaction. Duplicates (same id/source and identical content) skipped; same id with different content kept as-is and counted as conflict; ids that collide with other groups get fresh ids. Post-conditions: every imported group nets to zero; no loan over-repaid. Any error → full rollback, existing data untouched, message shown. Import history recorded.

## CSV

Group or full transactions with participants; personal ledger appended for full exports. Cells starting with `= + - @` are prefixed with `'` (formula-injection guard). CSV is export-only.
