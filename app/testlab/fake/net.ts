/**
 * How the made-up server answers: quick, slow, not at all, or refusing some writes. Picked by the link the app is
 * opened with (fakedata://set?net=slow), and changed the same way while it runs. `busy=1` keeps the JS thread busy.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking } from "react-native";

export enum Net {
	FAST = "fast",
	SLOW = "slow",
	/** No answer: requests give up after HANG_MS */
	HANG = "hang",
	/** Every third write is refused */
	FLAKY = "flaky",
	/** Every write is refused, after `wait` ms */
	REFUSE = "refuse",
}
const HANG_MS = 20_000;
const SCHEME = "fakedata://";

let net = Net.FAST;
let writes = 0;
let refusedAfter = 0;
/** Repeatable "random": a run on two phones gets the same waits */
let randomState = 7;
const random = () => (randomState = (randomState * 16807) % 2147483647) / 2147483647;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** How long this request takes */
export const latency = () =>
	net === Net.REFUSE ? refusedAfter : net === Net.SLOW ? 1500 + random() * 2500 : net === Net.HANG ? HANG_MS : 30 + random() * 40;
export const isHanging = () => net === Net.HANG;
/** Whether this write is refused (call once per write) */
export const refuses = () => net === Net.REFUSE || (net === Net.FLAKY && ++writes % 3 === 0);

const note = (text: string) => console.warn(`[fake] ${text}`);

/** Notes when a request went out and came back, while the server is slow: shows what waits for what */
export async function traced<T>(what: string, run: () => Promise<T>): Promise<T> {
	if (net !== Net.SLOW) return run();
	const from = Date.now();
	try {
		return await run();
	} finally {
		note(`${what} ${from % 1e6}-${Date.now() % 1e6}`);
	}
}

/** A phone with its hands full: the JS thread is taken for BUSY_MS, over and over */
const BUSY_MS = 650;
const BUSY_GAP_MS = 150;
let busy: ReturnType<typeof setInterval> | null = null;
function setBusy(on: boolean) {
	if (busy) clearInterval(busy);
	busy = null;
	if (on)
		busy = setInterval(() => {
			const until = Date.now() + BUSY_MS;
			while (Date.now() < until);
		}, BUSY_MS + BUSY_GAP_MS);
}

function obey(url: string | null) {
	if (!url?.startsWith(SCHEME)) return;
	const params = new Map(
		(url.split("?")[1] ?? "").split("&").map((p) => p.split("=").map(decodeURIComponent) as [string, string]),
	);
	const wanted = params.get("net") as Net | undefined;
	if (wanted && Object.values(Net).includes(wanted)) net = wanted;
	refusedAfter = Number(params.get("wait") ?? 0);
	setBusy(params.get("busy") === "1");
	note(`net=${net}`);
	const theme = params.get("theme");
	if (theme) {
		const { getActiveThemePrefs, setThemePrefs } = require("../../src/theme/prefs");
		setThemePrefs({ ...getActiveThemePrefs(), mode: theme });
	}
}

const started = Linking.getInitialURL()
	.then(obey)
	.catch(() => undefined);
Linking.addEventListener("url", ({ url }) => obey(url));

const LOG = "__fake_log_";
/** Saved writes: what the app wrote is still on "the server" after it was closed */
let logSize = 0;
export const saveLog = (text: string) => AsyncStorage.setItem(LOG + String(logSize++).padStart(6, "0"), text).catch(() => undefined);
async function readLog(): Promise<string[]> {
	const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(LOG)).sort();
	logSize = keys.length ? Number(keys[keys.length - 1].slice(LOG.length)) + 1 : 0;
	const rows = keys.length ? await AsyncStorage.getMany([...keys]) : {};
	return keys.map((k) => rows[k]).filter((v): v is string => !!v);
}

/** Before the first request: the link's choice and the earlier writes */
export const prepared = Promise.all([Promise.race([started, sleep(1500)]), readLog().catch(() => [] as string[])]).then(
	([, log]) => log,
);

// A busy JS thread: taps and animations driven from JS wait this long
let last = Date.now();
setInterval(() => {
	const late = Date.now() - last - 100;
	if (late > 250) note(`js busy ${late} ms`);
	last = Date.now();
}, 100);
