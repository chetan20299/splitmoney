# Testing strategy

## Automated (Jest, `npm test`)

| Suite | Covers |
|---|---|
| `finance.test.ts` | money parsing/formatting, all split modes, remainders, BigInt apportionment, multiple payers, refunds, settlement validation, settlement plan, 500-expense random zero-sum |
| `ledger.test.ts` | real SQL via `node:sqlite`: group isolation, cross-group members, non-member rejection, idempotent saves, partial/full settlement, edit/cancel/restore/delete + audit, refunds, member/person delete guards, history filters, personal lending example, borrowing, 10k-txn timing, **balance-trigger fuzz (300 ops)**, signed PDF rendering |
| `transfer.test.ts` | group export isolation, clean-install import, identity linking, same-name group, same file twice, merge new records, copy mode, unrelated data untouched, corrupted/incomplete/unsupported/tampered/injected/invalid-date/oversized/duplicate-id/non-member/unbalanced files, rollback on failure, encrypted full backup round trip, CSV escaping |
| `ui.test.tsx` | RN Testing Library: Money, Badge, AmountInput, disabled Button; PDF HTML escaping |
| `perf.test.ts` (opt-in `PERF=1`) | 100 people, 100 groups, 50k and 100k transactions |

`ledger` and `transfer` assert `verifyBalances()` (materialised = recomputed) after **every** test.

## Static checks

`npx tsc --noEmit` · `npx expo lint` · `npx expo-doctor` · `npx expo export --platform android|ios` (Metro bundle).

## Measured performance (desktop, node:sqlite; expect phones ~3–6× slower)

| Query | 50k txns | 100k txns |
|---|---|---|
| Dashboard | 77 ms | 101 ms |
| Groups list | 63 ms | 75 ms |
| History page | 53 ms | 4 ms |
| History filtered / search | 2–6 ms | 3–5 ms |
| Group balances | 1 ms | 1 ms |
| Full export + checksum | ~12 s | ~17 s |

Before the trigger-maintained balances and per-source history paging, the same dashboard/history took 2.5 s / 3.2 s at 100k.

## Device tests (manual — not yet executed)

1. Fresh install → onboarding → create group (4 people) → equal expense → verify +/− balances.
2. Selected-participant expense, % split, shares split, multiple payers; edit; cancel; restore; delete.
3. Settle up partial, then full → group shows "Settled".
4. Lend ₹10,000; repay 2,000 + 3,000 → ₹5,000 outstanding; overdue badge after due date.
5. PDFs: group, person, monthly, lending, borrowing, full — check A4, page numbers (Android), repeating headers, stripes, colours.
6. Android→Android Bluetooth: share one group (other groups exist) → receive → preview → import → verify only that group arrived. Repeat the same file → duplicates skipped.
7. Interrupt the Bluetooth transfer midway → retry; import of the partial file must be rejected.
8. iOS→iOS AirDrop, same as 6.
9. Password-protected export → wrong then right password.
10. App lock, dark mode, large font size, small phone (≤ 360 dp width).
