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
