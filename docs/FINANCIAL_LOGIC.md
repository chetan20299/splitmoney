# Financial logic

All amounts are **integer paise** (minor units). Parsing (`parseAmount`) accepts at most 2 decimals and rejects negatives; apportionment uses BigInt so `amount × weight` never loses precision.

## Splitting (`src/core/split.ts`)

| Mode | Input per participant | Rule |
|---|---|---|
| equal | — | `floor(total/n)`; the remainder paise go one each to the first participants |
| exact | paise | must sum exactly to the total |
| percent | basis points (100% = 10000) | must sum to 10000; largest-remainder apportionment |
| shares | integer weights | largest-remainder apportionment |

Only selected participants receive an allocation. Multiple payers: each payer's paid amount must sum to the total. `buildShares` merges payers and allocations into one row per person.

`validateShares`: Σpaid = Σowed = amount, no negatives, no duplicate person; a settlement has exactly one payer and one different receiver.

## Balances

`net(person) = Σ (paid − owed)` over active transactions in the group, with refunds reversed. A group's balances always sum to zero (tested with 500 random expenses and with a 300-operation fuzz of add/edit/cancel/restore/kind-flip/delete).

Example (spec): A pays ₹2,000 for A, B, C, D → A +₹1,500; B, C, D −₹500 each. If only A and B share, C and D are untouched.

Settlement (B pays A ₹x) is stored as B paid x, A owed x → B's debt shrinks by x, A's credit shrinks by x. Partial settlements are just smaller amounts.

Refund (A receives ₹400 back, shared by A and B): A −₹200, B +₹200 — i.e. it reduces what everyone spent.

Cancellation sets `status='cancelled'`: kept in history, excluded from balances, restorable. Delete removes it and writes an audit snapshot.

## Personal ledger

`outstanding = amount − Σ repayments`. Repayments larger than outstanding are rejected. Overdue = due date passed and outstanding > 0. Totals: lent, borrowed, received, paid, receivable, payable, overdue, settled count. The ledger never touches group balances.

Example (spec): lend ₹10,000; repay ₹2,000 then ₹3,000 → outstanding ₹5,000 (tested).

## Dashboard perspective

"You will receive" = Σ positive own group balances + personal receivable. "You owe" = Σ negative own group balances + personal payable. Displayed with sign: **+green** incoming, **−red** owed.
