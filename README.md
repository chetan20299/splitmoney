# SplitMoney

**Split Expenses. Track Everything. Stay Balanced.**
Created by **Chetan Punani** · +91 8490847492

Offline expense splitting, multiple groups and a personal lending/borrowing ledger — as an installable web app (PWA). Open it in a browser, add it to the home screen on iPhone or Android, and it runs full-screen like a native app, offline after the first visit. No account, no cloud: data stays in the browser's IndexedDB on that device and is shared only as files the user sends.

## Features

- Groups with icon, colour, archive/restore, per-group balances and settlement suggestions.
- Split equally, by exact amounts, percentages or shares; selected participants only; multiple payers; refunds; partial/full settlements; cancel/restore; audit log; receipt photos.
- Personal ledger: lend, borrow, credit, debit, advance, custom; partial repayments; overdue tracking.
- Dashboard, filterable paged history, PDF reports (via the browser's print → Save as PDF).
- Group-only or full backups as validated, checksummed, optionally AES-256 encrypted files; import with preview, merge / copy / skip, atomic rollback.
- Share sheet on phones (Bluetooth, Quick Share, AirDrop, any app); download on desktop.
- Light/dark/system theme, currency & date format, app lock (Face ID / fingerprint / device PIN via WebAuthn), storage view.

## Install on a phone

- **iPhone (Safari):** open the site → Share → **Add to Home Screen**.
- **Android (Chrome):** open the site → ⋮ → **Install app** / **Add to Home screen**.

## Develop

```bash
npm install
npm start                 # dev server (web)
npm test                  # Jest: finance, ledger, store, import/export, UI
PERF=1 npx jest __tests__/perf.test.ts   # 50k / 100k transaction scale test
npm run typecheck
npm run build             # static site → dist/ (+ service worker for offline)
npm run icons             # regenerate icons + per-icon imports
```

## Deploy (Vercel, free)

`vercel.json` holds everything (build command, `dist` output, SPA rewrite, caching headers).

1. Push this folder to GitHub.
2. vercel.com → **Add New → Project** → import the repo. If the app is in a subfolder, set **Root Directory** to it. Framework preset: **Other**.
3. Deploy. Every push to `main` redeploys.

Or from the CLI: `npx vercel` (preview) / `npx vercel --prod`.

## How data is stored

`src/db/store.ts` keeps every table in memory for instant synchronous reads and persists each record to IndexedDB (`splitmoney` database, one object store per table) as a compact tuple. A transaction's shares and a group's members are nested inside their parent record. Writes inside `tx()` are all-or-nothing and reach IndexedDB in one batch. See `docs/DATABASE_SCHEMA.md`.

Branding lives in `src/config/brand.ts`; the logo in `src/ui/logo.tsx` (`scripts/gen-icons.mjs` renders the same mark to PNG icons).
