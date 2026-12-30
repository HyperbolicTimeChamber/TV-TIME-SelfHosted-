import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

/** Settings → Check for Updates: what the store does with the server's entry, native parts stubbed */
const INSTALLED = 100;
const storage: Record<string, string> = {};
const stubs: Record<string, unknown> = {
	"react-native": { AppState: { currentState: "active" } },
	"@react-native-async-storage/async-storage": {
		__esModule: true,
		default: {
			getItem: async (key: string) => storage[key] ?? null,
			setItem: async (key: string, value: string) => void (storage[key] = value),
			removeItem: async (key: string) => void delete storage[key],
		},
	},
	"../../modules/update-notification": { __esModule: true, default: null },
	"../services/mixpanel": {
		rememberDrawerDownload: () => {},
		trackUpdateDownloadFinished: () => {},
		trackUpdateDrawerAction: () => {},
	},
	"../services/appUpdate": { INSTALLED_BUILD: INSTALLED, discardStaleDownload: () => {} },
};
const loader = Module as unknown as { _load: (id: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (id, ...rest) => stubs[id] ?? load(id, ...rest);
const { UpdatePhase, shouldOffer, useUpdateStore } =
	require("../src/stores/updateStore") as typeof import("../src/stores/updateStore");

const release = (build: number) => ({ version: "9.9.9", build, apkUrl: "https://x/a.apk" });
const check = (build: number | null) =>
	useUpdateStore.getState().applyCheckedRelease(build === null ? null : release(build));

beforeEach(() =>
	useUpdateStore.setState({
		release: null,
		simulation: null,
		skippedBuild: null,
		dismissed: false,
		phase: UpdatePhase.IDLE,
	}),
);

test("a newer build opens the drawer", () => {
	assert.equal(check(INSTALLED + 1), true);
	assert.equal(shouldOffer(useUpdateStore.getState()), true);
});

test("the same build, an older one or no entry: up to date, no drawer", () => {
	for (const build of [INSTALLED, INSTALLED - 1, null]) {
		assert.equal(check(build), false);
		assert.equal(shouldOffer(useUpdateStore.getState()), false);
	}
});

test('a build put off with "Not now", or a dismissed drawer, comes back when asked for', () => {
	useUpdateStore.setState({ skippedBuild: INSTALLED + 1, dismissed: true });
	assert.equal(check(INSTALLED + 1), true);
	assert.equal(shouldOffer(useUpdateStore.getState()), true);
});

test("a simulation still offers its pretend build, and is kept", () => {
	useUpdateStore.setState({ simulation: { force: false, build: INSTALLED }, dismissed: true });
	assert.equal(check(INSTALLED), true);
	assert.deepEqual(useUpdateStore.getState().simulation, { force: false, build: INSTALLED });
});

test("a download under way is left as it is", () => {
	useUpdateStore.setState({ release: release(INSTALLED + 1), phase: UpdatePhase.DOWNLOADING });
	assert.equal(check(INSTALLED + 1), true);
	assert.equal(useUpdateStore.getState().phase, UpdatePhase.DOWNLOADING);
});
