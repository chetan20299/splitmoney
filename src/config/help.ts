// "How to use" guide. Each topic is also shown by the ⓘ buttons next to the feature it explains.
export type HelpTopic = { id: string; title: string; body: string[]; examples?: string[] };

export const HELP: HelpTopic[] = [
  {
    id: 'start', title: 'Getting started',
    body: ['Create your profile once. Then add people (they don’t need the app) and create a group for anything you share: a trip, a flat, an office lunch club.',
      'Home shows what you will receive and what you owe across every group and personal record.'],
    examples: ['Create “Goa Trip” → add Ravi, Amit and Neha → start adding expenses.'],
  },
  {
    id: 'groups', title: 'Groups & members',
    body: ['Each group keeps its own balances, so a trip never mixes with your flat rent. Add or remove members from ⋯ → Edit group.',
      'A member who is part of an expense cannot be removed until that expense is deleted. Archive a finished group to hide it; balances stay safe.'],
  },
  {
    id: 'expense', title: 'Add & split an expense',
    body: ['Tap Add expense, enter the amount and what it was for, choose who paid and who shares it, then how to split:',
      '• Equally – everyone pays the same.\n• Amounts – type each person’s amount.\n• % – type each person’s percentage (must total 100%).\n• Shares – e.g. 2 shares for a couple, 1 for a single person.',
      'Only the people you select are charged. Use “Multiple payers” when more than one person paid the bill.'],
    examples: ['₹1,200 dinner, you paid, split equally by 4 → each owes ₹300; you get back ₹900.',
      '₹3,000 hotel by shares: Ravi 2, Amit 1 → Ravi ₹2,000, Amit ₹1,000.'],
  },
  {
    id: 'currency', title: 'Currencies & exchange rates',
    body: ['Your default currency is INR; change it in Settings → Currency. Each group can have its own currency (Edit group).',
      'Any amount can be entered in any currency: tap “Paid in” under the amount and search (e.g. “dong” or “VND”). SplitMoney converts it into the group’s currency (or your default for Personal and Spends) at that day’s rate. The rate is downloaded once a day and saved, so it also works offline with the last rate.',
      'Tap ✎ to type your own rate (e.g. the one on your bank SMS). “Lock this rate” makes it the rate used every time until you unlock it (Settings → Exchange rates).',
      'Each entry keeps the original amount and the rate used, so old entries never change when rates move. Balances, totals and settlements are always in one currency, so a group mixing INR, USD and VND still adds up.'],
    examples: ['INR group in Vietnam: dinner ₫1,000,000 at 1 VND = ₹0.0033 → recorded as ₹3,300, shown as “₫1,000,000 @ 0.0033”.',
      'Taxi $20 in the same group at 1 USD = ₹84 → ₹1,680. Group total in ₹ includes both.',
      'Locked 1 USD = ₹83 → every USD entry uses ₹83 until you unlock it.'],
  },
  {
    id: 'fee', title: 'ATM / bank charges',
    body: ['When cash withdrawn abroad (or a card payment) has an extra fee, turn on “ATM / bank charges” in the expense and enter the fee in the same currency as the amount.',
      'Split like the expense (default): everyone pays the fee in proportion to their share. Only the payer: the person who withdrew pays all of it.'],
    examples: ['₹3,000 split Amit ₹1,000 / Ravi ₹2,000 + ₹150 fee split → Amit ₹1,050, Ravi ₹2,100.', 'Same with “Only Ravi” → Amit ₹1,000, Ravi ₹2,150.'],
  },
  {
    id: 'exchange', title: 'Currency exchange notes',
    body: ['On a trip, note every currency exchange to remember the rate you got: group ⋯ → Currency exchange note. Enter what you gave and what you got, where (location), who, and the date.',
      'These notes are for reference only: they are never counted in group totals or balances. Add what you spend with that cash as normal expenses in whatever currency you paid.',
      'Chains work too: INR → USD, then USD → VND. SplitMoney works out what one dong really cost you in rupees (several exchanges are averaged). When you add an expense in that currency, tap “Use your exchange rate” so the group shares the true cost instead of the market rate.',
      'The group PDF shows “How your money was converted”: the route, what you got, what it cost, your rate and today’s market rate.'],
    examples: ['₹50,000 → $600 at Mumbai airport → 1 USD = ₹83.33.', '$200 → ₫5,000,000 in Hanoi → 1 USD = ₫25,000.',
      'Both together: ₫5,000,000 cost $200 = ₹16,667 → your rate 1 VND = ₹0.00333. A ₫1,000,000 hotel bill is then recorded as ₹3,333.'],
  },
  {
    id: 'spends', title: 'My Spends',
    body: ['The Spends tab tracks your own day-to-day spending: food, fuel, shopping, bills. It is completely separate from groups (shared bills) and Personal (money lent or borrowed) and never changes any balance.',
      'Add a spend with amount (any currency), category, payment method, note and date. Switch between Daily, Weekly and Monthly, move back with ‹ ›, and see charts: day by day, and by category. Tap a category to see only its entries; search by note, category or payment method.'],
    examples: ['Monthly view: ₹18,400 this month · ₹613 per day · 12% less than last month; Food 38%, Fuel 22%…'],
  },
  {
    id: 'outside', title: 'Bills with people outside the group',
    body: ['Turn on “Bill includes people outside this group”, enter the whole bill and how many people shared it. Only your group’s part is recorded.'],
    examples: ['₹900 for 3 people, 2 from the group → ₹300 each; the group records ₹600, the outside friend pays their own ₹300.'],
  },
  {
    id: 'round', title: 'Round figures',
    body: ['On by default. When an expense is saved, any paise go up to the next whole rupee, so nobody has to pay odd amounts like ₹333.33.',
      '1. The total goes up: ₹50.10 is saved as ₹51.\n2. Everyone else’s share goes up to a whole number, and the person who paid takes the small difference on their own share, so the shares always add up to the total.',
      'It is not used when you type each amount yourself (Amounts) or when several people paid. Turn it off in Settings → Round figures, or for a single expense with the switch on the expense screen.'],
    examples: ['Total ₹50.10 → saved as ₹51.',
      '₹1,000 split by 3, you paid → Ravi ₹334, Amit ₹334, your share ₹332 (total ₹1,000).',
      '₹100 split by 3 and the payer is not sharing → ₹34, ₹33, ₹33.',
      'Round figures off → ₹333.34, ₹333.33, ₹333.33.'],
  },
  {
    id: 'settle', title: 'Settle up',
    body: ['The Overview tab shows the fewest payments that clear everyone’s balance. Tap Settle on a row (or Settle up) when someone pays, choose how they paid, and save.',
      'Partial payments are fine: the rest stays pending.'],
    examples: ['Amit owes ₹600 and pays ₹400 → record ₹400; ₹200 stays pending.'],
  },
  {
    id: 'refund', title: 'Refunds',
    body: ['Group → Expenses → Record a refund, when money comes back (a cancelled booking, a deposit). It reduces what everyone spent, in the same proportions you choose.'],
  },
  {
    id: 'personal', title: 'Personal lending & borrowing',
    body: ['The Personal tab tracks money between you and one person, separate from groups. Give money (lend, advance, debit) or Borrow money (borrow, credit).',
      'Add a due date if you expect it back by a certain day. Record each repayment as it happens; partial repayments are fine.'],
    examples: ['You lend Ravi ₹5,000 due 10 Jan. He pays ₹2,000 → ₹3,000 still to receive.'],
  },
  {
    id: 'interest', title: 'Interest',
    body: ['Off by default. Turn it on for one personal record (Give/Borrow money) or for a whole group (Edit group). Enter the rate (up to 2 decimals, e.g. 1.5%), how often it is added (Month, Quarter, Six months, Year) and the date it starts from.',
      'It is simple interest, counted per day on what is still owed: a month = 30 days, a quarter = 90, six months = 180, a year = 365. Part payments lower the interest from that day on.',
      'Personal: a repayment first pays the interest due, then the amount. Groups: interest builds on what each member owes; when you settle, “Include interest” adds it to that payment.'],
    examples: ['₹10,000 at 2% a month → 30 days = ₹200, 45 days = ₹300.',
      '₹10,000 at 2% a month; ₹5,000 repaid after 30 days → next 30 days add only ₹100. Total interest ₹300.',
      '₹50,000 at 12% a year for 73 days → 50,000 × 12% × 73/365 = ₹1,200.'],
  },
  {
    id: 'days', title: 'Days pending',
    body: ['SplitMoney shows how long money has been waiting. Groups count from the day the group started to today (or to the day you export a PDF). Personal records count from the day the money was given until it is fully repaid.'],
    examples: ['Group started 1 Dec, today 9 Dec → “Running 8 days”.', 'Lent on 1 Nov, repaid on 21 Nov → “Settled in 20 days”.'],
  },
  {
    id: 'remind', title: 'Payment reminders',
    body: ['Tap the bell next to someone who owes you (group Balances, or a personal record). SplitMoney writes a polite message with the amount, days pending, interest (if on) and your UPI details. Edit it if you like, then send it on WhatsApp, share it any other way, or copy it.',
      'Set the date you expect the money. When that day comes, SplitMoney asks you: Received → record the payment; Not yet → send a reminder or add interest; Later → ask again tomorrow.'],
    examples: ['“Hi Ravi, a gentle reminder: ₹600 is pending for Goa Trip (12 days). You can pay to UPI chetan@okicici. Thank you!”'],
  },
  {
    id: 'pay', title: 'Your payment details',
    body: ['Settings → Receive payments: add your UPI ID and the number you use on GPay, PhonePe or Paytm. They appear in reminders and at the top of every PDF report, so others can copy them and pay you. In the PDF, tapping the UPI ID on a phone opens a UPI app.'],
    examples: ['UPI ID: yourname@okhdfcbank · GPay/PhonePe: 98xxxxxx10'],
  },
  {
    id: 'reports', title: 'PDF reports & filters',
    body: ['Settings → PDF reports: group report, person statement, lending, borrowing, monthly and complete statement. Each opens a preview, then share (WhatsApp, Mail…) or download.',
      'In a group, Expenses → filter by date, type, currency paid in, category, payment method or member, then “PDF of these results”.',
      'Group ⋯ → Group report (PDF) lets you choose: the whole group or one member, the currency to show amounts in (group currency or any other at today’s rate), and which currencies to include (e.g. only VND entries, or only the group currency).',
      'Entries paid in another currency show the original amount and rate in a “Paid in” column, and “Spending by currency” sums each currency.',
      'Colours: green = to receive, red = to pay, blue = settled, orange = pending.'],
  },
  {
    id: 'history', title: 'All activity',
    body: ['Home → Recent activity → See all activity lists every group and personal entry in one timeline. Search, or filter by group, person, type, date, category or payment method. Tap any entry to see details, edit, cancel or delete it.'],
  },
  {
    id: 'backup', title: 'Backup, share & restore',
    body: ['Settings → Backup & share: save a full backup or share one group as a file (optionally with a password), CSV or PDF. Send it by Bluetooth, Nearby Share, AirDrop, WhatsApp or email.',
      'Settings → Restore & import: open the file. You see a preview first and choose whether to merge, copy or skip each group. Nothing is duplicated if you import the same file twice.'],
  },
  {
    id: 'privacy', title: 'Privacy & app lock',
    body: ['There is no account and no server: your data lives only on this device and works offline. The only internet use is a once-a-day exchange-rate download, which sends nothing but a currency code. Turn on App lock in Settings to require your fingerprint, face or device PIN. Make a backup now and then.'],
  },
];

export const helpTopic = (id: string) => HELP.find((t) => t.id === id)!;
