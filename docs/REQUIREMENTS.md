# SplitMoney — Requirements

**App:** SplitMoney · **Tagline:** Split Expenses. Track Everything. Stay Balanced. · **Created by:** Chetan Punani (+91 8490847492)

Offline-first expense splitting, group management and personal ledger for Android and iOS. No account, no server, no paid API. All records live in an on-device SQLite database.

## Functional scope and where it lives

| Area | Requirement | Implementation |
|---|---|---|
| People | CRUD, phone, notes, initials, optional photo, history, outstanding balance; not required to install app | `src/app/people.tsx`, `person/[id].tsx`, `person/edit.tsx`, `repo.ts` people section |
| Groups | Friends/Family/Travel/Business/Office/Shopping/Personal/Custom; create, edit, delete, archive, restore, members, icon, colour, description, history, balances, settlement, PDF, group backup/import | `group/edit.tsx`, `group/[id].tsx`, `share.tsx`, `receive.tsx` |
| Splitting | Equal, exact, percent, shares (covers two-person equal/unequal, custom), selected participants, multiple payers, partial/full settlements, refunds, adjustments, cancellation | `src/core/split.ts`, `expense.tsx`, `settle.tsx` |
| Personal ledger | Lend, borrow, credit, debit, advance, custom; partial/full repayment, refund, adjustment; totals, overdue, settled | `repo.ts` loans section, `(tabs)/personal.tsx`, `loan/*` |
| Transactions | Full CRUD, idempotent save, confirmation before delete, cancel/restore, audit log, receipts | `repo.saveTxn`, `txn/[id].tsx` |
| History | Filters: group, person, date/month/year/custom, amount, type, status, lending/borrowing, search; colour coding | `(tabs)/transactions.tsx`, `repo.listHistory` |
| Dashboard | Receivable, payable, net, groups, personal overview, recent, pending | `(tabs)/index.tsx`, `repo.dashboard` |
| PDF | Group, person, lending, borrowing, monthly, full statement; A4, repeating headers, page breaks | `src/services/pdf.ts`, `reports.tsx` |
| Sharing | Share sheet (file, CSV, PDF), Bluetooth/Nearby/AirDrop, group-only export, validated import with preview, conflict handling, atomic rollback, optional password | `src/core/exchange.ts`, `src/db/transfer.ts`, `share.tsx`, `receive.tsx` |
| Backup/restore | Full + per-group, JSON/CSV/PDF, duplicate detection, version validation, corruption detection | same as sharing |
| Storage | Sizes for DB, attachments, PDFs, backups, temp; clear cache/exports/unused attachments | `storage.tsx`, `services/files.ts` |
| Settings | Theme (system/light/dark), currency, date format, language (English), app lock, backup, storage, Bluetooth info, privacy, about | `(tabs)/settings.tsx`, `about.tsx` |

## Non-functional

- Money is integer paise everywhere; no floating point arithmetic on amounts.
- Group balances never mix: every transaction belongs to exactly one group; personal loans are a separate ledger.
- Imports are validated, previewed and applied in a single SQLite transaction.
- Works without internet; no network permission is used for app features.
- Performance targets: 100 people, 100 groups, 100k transactions (see `TESTING_STRATEGY.md` for measured numbers).

## UI rules (from the product owner)

- Paginate any list that can grow large.
- Directional amounts are signed and bold: **+green** = money coming to you, **−red** = money you owe. Same in PDFs.
- PDF tables alternate two shades of one colour.
