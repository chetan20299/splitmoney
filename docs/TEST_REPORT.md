# Test report — 2026-12-03

Environment: Windows 11, Node 22.22.2, Expo SDK 58.1.1, React Native 0.88.1, Jest 30 (jest-expo), SQLite via `node:sqlite`.

## Results (executed)

| Check | Result |
|---|---|
| `npx jest` | **54 passed**, 2 skipped (opt-in scale suite), 0 failed — 4 suites |
| `PERF=1 npx jest __tests__/perf.test.ts` | 2 passed (50k and 100k transactions; timings in TESTING_STRATEGY.md) |
| `npx tsc --noEmit` | 0 errors |
| `npx expo lint` | 0 errors, stylistic warnings only (ternary statements, hook deps on Reanimated shared values) |
| `npx expo-doctor` | 20/20 checks passed |
| `npx expo export --platform android` / `ios` | both bundles built (Hermes, ~7.7 MB) |
| `npx expo install --check` | dependencies up to date |

Bugs found and fixed by the tests/checks during development: participant "Clear" reset by render-time default; 2–3 s dashboard/history at 100k (fixed with trigger-maintained balances + per-source paging); slow canonical JSON; React-Compiler lint violations (inline components, setState in effects).

## Not executed

| Item | Reason |
|---|---|
| Android/iOS app on a device or emulator | no Android SDK/Java or macOS in this environment; EAS not logged in |
| Bluetooth / Quick Share / AirDrop transfers | require physical devices — **not claimed as working until tested** |
| PDF visual check on device (page numbers, stripes) | requires a device; HTML output is unit-tested |
| EAS builds (APK / AAB / iOS) | `eas whoami` → "Not logged in" |
| Maestro E2E | needs an installed build |
