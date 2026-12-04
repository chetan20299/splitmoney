# Bluetooth implementation

## What is implemented

"Share via Bluetooth / Nearby" (`share.tsx`, format `bluetooth`) prepares the export file and opens the **system share sheet**:

- **Android:** the sheet lists **Bluetooth** (classic Bluetooth Object Push, OPP) and **Quick Share**. Pairing, consent and transfer are handled by Android. The receiver accepts the file; it lands in Downloads (or `Bluetooth/`). In SplitMoney: *Receive data → Choose received file*, or tap the notification and open with SplitMoney.
- **iOS:** the sheet offers **AirDrop** (Bluetooth LE discovery + peer-to-peer Wi-Fi, no internet). The receiver picks SplitMoney or saves to Files.

SplitMoney requests **no Bluetooth, location or nearby-devices permission** — the OS share target owns them. Settings → *Bluetooth & nearby sharing* explains the flow and links to system settings.

## Platform limits (not workarounds we can code around)

| Pair | Works offline? | How |
|---|---|---|
| Android → Android | Yes | Bluetooth (OPP) or Quick Share |
| iPhone → iPhone/iPad | Yes | AirDrop |
| Android ↔ iPhone | **No classic Bluetooth file transfer exists** — iOS has no OPP | USB cable/Files, or any messaging app when online; newer Quick Share ↔ AirDrop interop depends on OS versions and is not assumed |

## Not implemented, and why

A custom in-app BLE transport (discovery + chunked GATT transfer) was evaluated and **not shipped**:
- iOS↔Android needs one side in BLE *peripheral* mode; the common RN library (`react-native-ble-plx`) is central-only, and peripheral libraries are unmaintained or platform-specific.
- It requires Bluetooth/location runtime permissions and background restrictions handling.
- **It cannot be verified without two physical devices**, and the project rules forbid claiming untested Bluetooth functionality.

The import pipeline is transport-agnostic (`parsePackage` takes text), so a future BLE/Wi-Fi Direct transport only needs to deliver the same file.

## Testing status

| Scenario | Status |
|---|---|
| Package build, validation, import isolation, duplicates, corruption, rollback | **Automated, passing** (Jest) |
| Android → Android via Bluetooth | **Not yet tested on physical devices** |
| iOS → iOS via AirDrop | **Not yet tested on physical devices** |
| Interrupted / disconnected transfer | Handled by the OS; a truncated file fails JSON/checksum validation (automated test: corrupted / incomplete data) |

Manual test script: see `TESTING_STRATEGY.md` § Device tests.
