import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

/** Closing the update drawer while it downloads, with a stand-in for the native download service */
const INSTALLED = 100;
type DownloadEvent = { type: string; fraction?: number; uri?: string };
let send: (event: DownloadEvent) => void = () => {};
const native: string[] = [];
const installed: string[] = [];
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
	"../../modules/update-notification": {
		__esModule: true,
		default: {
			startDownload: () => native.push("start"),
			cancelDownload: () => native.push("cancel"),
			addListener: (_name: string, listener: typeof send) => (send = listener),
		},
	},
	"../services/mixpanel": {
		rememberDrawerDownload: () => {},
		trackUpdateDownloadFinished: () => {},
		trackUpdateDrawerAction: () => {},
	},
	"../services/appUpdate": {
		INSTALLED_BUILD: INSTALLED,
		discardStaleDownload: () => {},
		installApk: async (uri: string) => void installed.push(uri),
	},
};
const loader = Module as unknown as { _load: (id: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (id, ...rest) => stubs[id] ?? load(id, ...rest);
const { UpdatePhase, shouldOffer, useUpdateStore } =
	require("../src/stores/updateStore") as typeof import("../src/stores/updateStore");

const BUILD = INSTALLED + 1;
const store = () => useUpdateStore.getState();
const drawerOpen = () => shouldOffer(store());

/** Upgrade Now, a bit downloaded, drawer closed */
beforeEach(() => {
	native.length = 0;
	installed.length = 0;
	for (const key of Object.keys(storage)) delete storage[key];
	useUpdateStore.setState({
		release: { version: "9.9.9", build: BUILD, apkUrl: "https://x/a.apk" },
		simulation: null,
		skippedBuild: null,
		dismissed: false,
		hidden: false,
		phase: UpdatePhase.IDLE,
	});
	store().startDownload();
	send({ type: "progress", fraction: 0.2 });
	store().close();
});

test("the download goes on, out of sight, and isn't put off", () => {
	assert.deepEqual(native, ["start"]);
	assert.equal(drawerOpen(), false);
	send({ type: "progress", fraction: 0.6 });
	// Leaving the app and coming back (UpdateGate) doesn't bring it up either
	useUpdateStore.setState({ dismissed: false });
	assert.equal(drawerOpen(), false);
	assert.equal(store().progress, 0.6);
	assert.deepEqual(storage, {});
});

test("done: the drawer is back with Install, the installer waits for it", () => {
	send({ type: "done", uri: "file:///a.apk" });
	assert.equal(drawerOpen(), true);
	assert.equal(store().phase, UpdatePhase.READY);
	assert.deepEqual(installed, []);
	store().install();
	assert.deepEqual(installed, ["file:///a.apk"]);
});

test("failed: the drawer is back with Try Again", () => {
	send({ type: "failed" });
	assert.equal(drawerOpen(), true);
	assert.equal(store().phase, UpdatePhase.FAILED);
});

test("cancelled on the notification: not offered again until asked for", () => {
	send({ type: "cancelled" });
	assert.equal(store().phase, UpdatePhase.IDLE);
	useUpdateStore.setState({ dismissed: false });
	assert.equal(drawerOpen(), false);
	assert.equal(store().applyCheckedRelease(store().release), true);
	assert.equal(drawerOpen(), true);
});

test("Check for Updates shows the running download", () => {
	assert.equal(store().applyCheckedRelease(store().release), true);
	assert.equal(drawerOpen(), true);
	assert.equal(store().phase, UpdatePhase.DOWNLOADING);
});

test("with the drawer open: done opens the installer, Cancel Download stops it, closing the offer is Not now", () => {
	useUpdateStore.setState({ hidden: false });
	send({ type: "done", uri: "file:///a.apk" });
	assert.deepEqual(installed, ["file:///a.apk"]);
	useUpdateStore.setState({ phase: UpdatePhase.DOWNLOADING });
	store().cancelDownload();
	assert.deepEqual(native, ["start", "cancel"]);
	assert.equal(drawerOpen(), true);
	store().close();
	assert.equal(drawerOpen(), false);
	assert.equal(store().skippedBuild, BUILD);
});
