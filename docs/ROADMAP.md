# Roadmap

| Phase | Status |
|---|---|
| 1 R&D & architecture | Done (these docs) |
| 2 Database & financial engine | Done, tested |
| 3 People & groups | Done |
| 4 Splitting & settlements | Done |
| 5 Personal lending & borrowing | Done |
| 6 History & dashboard | Done (paged, filtered) |
| 7 PDF reports | Done (device check pending) |
| 8 Backup, import, export | Done, tested |
| 9 Bluetooth / local sharing | OS share sheet (Bluetooth, Quick Share, AirDrop) done; physical-device verification pending |
| 10 Branding & animations | Done (logo, icons, splash, onboarding, loaders, toasts, empty states) |
| 11 Security & performance | Done (encryption, validation, triggers, indexes, 100k measured) |
| 12 Automated testing | Done (54 tests + opt-in scale suite) |
| 13 Builds | Configured (`eas.json`); **blocked on `eas login`** |
| 14 Final QA | Pending device runs (see TESTING_STRATEGY § Device tests) |

## Next

- Run the device test script on 2 Android + 2 iOS devices; record results here.
- Maestro E2E flows for onboarding → expense → settle → export/import (needs a built app).
- Optional in-app BLE/Wi-Fi Direct transport (only after physical testing is possible).
- Translations (strings are centralised enough to extract).
- Streamed export for >100k transactions (currently builds the whole JSON in memory, ~17 s on desktop at 100k).
