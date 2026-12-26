/**
 * Unit tests run offline. Background lookups a screen starts on its own (viewer's country, title images,
 * custom lists) fail or stay pending at once, the same on every machine; a test that cares about one mocks
 * it. A real connection fails the test that opened it, by name. (Emulator tests don't load this file)
 */
import net from "node:net";
import { afterEach, vi } from "vitest";

globalThis.fetch = () => Promise.reject(new TypeError("Offline in unit tests"));

if (typeof XMLHttpRequest !== "undefined") {
	class OfflineRequest extends EventTarget {
		onerror: (() => void) | null = null;
		open() {}
		setRequestHeader() {}
		abort() {}
		send() {
			queueMicrotask(() => this.onerror?.());
		}
	}
	globalThis.XMLHttpRequest = OfflineRequest as unknown as typeof XMLHttpRequest;
}

vi.mock("firebase/firestore", async (original) => {
	const pending = () => new Promise<never>(() => {});
	return {
		...(await original<typeof import("firebase/firestore")>()),
		getDoc: pending,
		getDocs: pending,
		getDocFromServer: pending,
		getDocsFromServer: pending,
		getCountFromServer: pending,
		runTransaction: pending,
		onSnapshot: () => () => {},
	};
});

const connections: string[] = [];
net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
	const [target] = args.flat() as [{ host?: string; port?: number } | number | undefined];
	connections.push(typeof target === "object" ? `${target.host}:${target.port}` : String(target));
	process.nextTick(() => this.destroy(new Error("Offline in unit tests")));
	return this;
};

afterEach(() => {
	const opened = connections.splice(0);
	if (opened.length) throw new Error(`Unit test opened a real connection: ${opened.join(", ")}`);
});
