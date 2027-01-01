# Tests

| | app/, functions/ | web/ |
|---|---|---|
| All unit tests | `npm test` | `npm test` |
| Only what a change since `origin/development` can affect | `npm run test:changed` (`-- <ref>` for another base) | `npm run test:changed` |
| While editing | `npm run test:watch` | `npm run test:watch` |

`npm run test:emulator` (repo root, needs the Firebase CLI): the tests in `web/tests/emulator` and `functions/test/emulator`, on the Auth + Firestore emulators.

- **Runner:** app and functions share `scripts/unit-tests.mjs` (incremental `tsc`, so types are checked, then `node --test` with a process per file on every core). Web uses Vitest projects: `unit` (`*.test.ts`, no DOM), `dom` (`*.test.tsx`, jsdom), `emulator`. A `.ts` test that needs `window` starts with `// @vitest-environment jsdom`.
- **Web unit tests are offline** (`web/tests/setup/offline.ts`): requests fail at once, Firestore reads stay pending, and a real connection fails the test. Mock the hook or service a test is about.
- **Clocks:** no real waits. Use `vi.useFakeTimers()` / node's `t.mock.timers`.
- **Shared logic** (`app/src/utils`) is tested once: in `app/tests`, or `web/tests/utils` where it already lives there, not in both.
- **Tables:** cases that differ only in values go in one `it.each` with a name per row.
- **CI:** `tests.yml` runs the affected and the emulator tests on pull requests. The staging and production workflows run every unit test. A change to a `package.json`, lockfile, tsconfig or the runner runs everything.

## Fake-data app (Test Lab and local chaos runs)

The real app as a release build on made-up data: no sign-in, no server, nothing of the Firebase project in the APK. Lives in `app/testlab`.

- **Data:** `node app/testlab/make-fixture.mjs <dump.json>` writes `fake/fixture.js` (gitignored; real user ids and tokens are replaced). About 400 titles in the Watch List, 1,500 in the history, 26,000 watched episodes.
- **Build:** `app/testlab/build.sh` → `testlab/out/app.apk` (package `com.tvtimerevived.app.fake`) and `driver.apk`, then `check.sh`, which fails if the APK holds the real project id, API key, app id, Mixpanel token or web host. Run `check.sh` again before any upload.
- **How:** `FAKE_DATA=1` makes `metro.config.js` swap the Firebase packages and the TMDB client for the files in `testlab/fake`. It refuses to run with `EXPO_PUBLIC_RELEASE_CHANNEL` set.
- **Server behaviour, by link:** `fakedata://set?net=fast|slow|hang|flaky` and `fakedata://set?theme=light|dark`. `net=refuse&wait=300` refuses every write after 300 ms. `busy=1` keeps the JS thread busy in short bursts, like a slow phone (a link without it ends it).
- **Driver:** `FakeDataRun.java`, one test per step, most important first. A failed step is noted and the next still runs; after 265 s the rest are skipped (Test Lab stops at 5 minutes). Results, frame stats and screenshots: `/sdcard/Android/data/com.tvtimerevived.app.fake.driver/files/out`.
- **Animations:** Test Lab turns them off on most physical phones. The driver turns them on for every step except `s05_noAnimations`, which tests the "Remove animations" setting.
- **Slow start:** `[fake] own work so far` in the log is the made-up server's share of the JS time.
- **One expected request to Google:** native Crashlytics asks for its settings at the first start. The network security config trusts only picture and video hosts, so the connection is refused. `i.ytimg.com` (trailer pictures) and YouTube are allowed.
- **Timings count only with free memory:** on a Mac with under ~1 GB free, the emulator alone stalls the JS thread for seconds.
