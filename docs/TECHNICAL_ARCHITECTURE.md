# Technical architecture

## Stack (Expo SDK 58)

| Concern | Choice | Notes |
|---|---|---|
| Runtime | React Native 0.88, Expo 58, TypeScript 6 | New architecture, Hermes |
| Navigation | Expo Router (`src/app/`) | file-based; `+native-intent.tsx` routes opened files to `/receive` |
| Database | expo-sqlite (synchronous API) | WAL, foreign keys on, versioned migrations |
| State | Zustand (`src/state/settings.ts`) | settings + a `rev` counter; screens re-query after mutations |
| Validation | Zod 4 (strict objects) | import packages |
| Crypto | @noble/hashes (SHA-256, PBKDF2), @noble/ciphers (AES-256-GCM) | pure JS, audited; random bytes via expo-crypto polyfill |
| PDF | expo-print (HTML → PDF, offline) | |
| Files/share | expo-file-system (new `File`/`Directory` API), expo-sharing (send + receive), expo-document-picker | |
| UI | Custom kit (`src/ui/kit.tsx`), Reanimated 4, Lucide icons, react-native-svg, expo-linear-gradient | |
| Other | expo-local-authentication (app lock), expo-image-picker (photos/receipts), expo-haptics, datetimepicker | |

## Layers

```
src/
  core/        pure logic, no React/Expo: money.ts, split.ts, exchange.ts (format+crypto+validation), id.ts
  db/          db.ts (adapter interface), expoDb.ts (device), schema.ts (migrations), repo.ts (queries), transfer.ts (export/import)
  services/    files.ts (fs, share, pick, storage), pdf.ts (report builders), share.ts (export orchestration)
  state/       settings store, useData hook
  ui/          theme tokens, component kit, list rows
  app/         screens (Expo Router)
  config/      brand.ts — single source for name, tagline, creator, contact, identifiers
```

- **Financial logic is pure** (`core/`) and tested without a device.
- **DB adapter** (`Db` interface) has two implementations: expo-sqlite on device and Node's built-in `node:sqlite` in Jest, so every SQL statement and trigger is exercised by tests.
- **Reads are synchronous** (`useData(fn, deps)`): sub-millisecond to ~100 ms at 100k rows; mutations go through `act()` which bumps `rev`, shows a toast/haptic, and converts `UserError`/`ImportError` into friendly alerts. Unknown errors never show stack traces.
- **Idempotent writes:** every form generates its record id when it opens; a double tap re-inserts the same id and is ignored.

## Balance model

Each transaction has one row per involved person in `transaction_shares` with `paid` and `owed`. A share contributes `paid − owed` to its person's group balance (sign reversed for refunds), only while the transaction is `active`. The `balances` table holds these sums per (group, person) and is maintained by SQLite triggers (insert/update/delete of shares, status/kind change, delete of transactions). `repo.verifyBalances()` recomputes from scratch; the test suite asserts it after every test and in a 300-operation fuzz test.

Settlement suggestions use a greedy largest-creditor/largest-debtor plan (`settlementPlan`).

## Identifiers

- Android package / iOS bundle: `com.chetanpunani.splitmoney`
- URL scheme: `splitmoney`
- EAS project: `92a4a23e-b7b1-4c99-834c-4daac066427c`
