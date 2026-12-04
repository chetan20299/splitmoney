# Local sharing architecture

Nothing is ever uploaded by SplitMoney. Data leaves the phone only as a file the user explicitly sends through the operating system.

## Send (`share.tsx` → `services/share.ts` → `services/files.ts`)

1. User picks scope: **one group** or **full backup**, and format.
2. The package is built from SQLite (`buildPackage`) — a group export contains only that group, its members and its transactions; never other groups or personal loans.
3. Optional: phone numbers/notes included only if the user turns it on; optional password (AES-256-GCM, PBKDF2-SHA256 150k iterations).
4. File written to the app cache `exports/` folder and handed to the OS share sheet (`expo-sharing`).

| Format | File | Can be imported back |
|---|---|---|
| SplitMoney file | `*.splitmoney.json` (application/json) | yes |
| Bluetooth / Nearby / AirDrop | `*.splitmoney.txt` (text/plain, same JSON content) | yes |
| CSV | `.csv` | no (spreadsheet) |
| PDF | `.pdf` | no (report) |

The Bluetooth variant uses `.txt` because Android's built-in Bluetooth receiver (OPP) only accepts an allow-list of MIME types; `application/json` is rejected on many devices while `text/plain` is accepted.

## Receive (`receive.tsx`)

Entry points, all offline:
- **Choose received file** (document picker) — e.g. Android Bluetooth saves to Downloads/Bluetooth.
- **Open with / Share to SplitMoney** — Android `VIEW` intent filters (json, text, octet-stream) and `SEND` share intents (expo-sharing receive) route to `/receive?uri=…`.
- **iOS AirDrop / Files "Open in"** — document types `public.json`, `public.plain-text` registered; `+native-intent.tsx` routes `file://` URLs to `/receive`.

Then: read (25 MB cap) → parse/validate (see `IMPORT_EXPORT_VALIDATION.md`) → password prompt if encrypted → **preview** → user confirms → atomic import → success screen.

## Why not a custom in-app Bluetooth protocol

See `BLUETOOTH_IMPLEMENTATION.md`. In short: the OS transports (Android Bluetooth OPP and Quick Share, Apple AirDrop) are offline, paired/authenticated by the OS, need no extra permissions in SplitMoney, and are already tested on millions of devices. A custom BLE data channel would need peripheral-mode support on both OSes and could not be verified without physical devices in this environment.
