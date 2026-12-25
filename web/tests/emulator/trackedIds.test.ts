/**
 * The saved list of tracked titles (Search's ticks, Calendar) against the Firebase emulators with the real
 * firestore.rules (see alertMark.test.ts): npm run test:alert-mark (repo root). Skipped otherwise
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut } from "firebase/auth";
import { connectFirestoreEmulator, deleteDoc, doc, getFirestore, serverTimestamp, setDoc, Timestamp } from "firebase/firestore";
import "../../src/firebase";
import { CacheKey, TRACKED_IDS_FULL_MS } from "@app/enums";

/** Docs each getDocs call returned: what's billed */
const reads: number[] = [];
vi.mock("firebase/firestore", async (original) => {
	const real = await original<typeof import("firebase/firestore")>();
	return {
		...real,
		getDocs: async (q: never) => {
			const snap = await real.getDocs(q);
			reads.push(snap.size);
			return snap;
		},
	};
});

import { loadTrackedDocIds } from "@app/hooks/trackedIdsStore";

const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;

describe.skipIf(!FS || !AUTH)("Saved tracked titles (Firebase emulators)", { timeout: 20_000 }, () => {
	let uid = "";
	const tracking = (id: string) => doc(getFirestore(), "users", uid, "tracking", id);
	const deletion = (id: string) => doc(getFirestore(), "users", uid, "trackingDeletions", id);
	const add = (id: string) =>
		setDoc(tracking(id), { tmdbId: Number(id.split("_")[1]), mediaType: id.split("_")[0], status: "watching", updatedAt: serverTimestamp() });
	const remove = async (id: string) => {
		await deleteDoc(tracking(id));
		await setDoc(deletion(id), { updatedAt: serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + 1e9) });
	};
	const load = async () => {
		reads.length = 0;
		return [...(await loadTrackedDocIds(uid))].sort();
	};
	const edit = (patch: object) => {
		const key = CacheKey.TRACKED_IDS + uid;
		localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), ...patch }));
	};

	beforeAll(() => {
		connectAuthEmulator(getAuth(), `http://${AUTH}`, { disableWarnings: true });
		const [host, port] = FS!.split(":");
		connectFirestoreEmulator(getFirestore(), host, Number(port));
	});
	afterAll(() => signOut(getAuth()));
	beforeEach(async () => {
		localStorage.clear();
		uid = (await createUserWithEmailAndPassword(getAuth(), `t${Date.now()}@example.com`, "emulator-only")).user.uid;
		for (let i = 1; i <= 40; i++) await add(`tv_${i}`);
	});

	it("reads everything once, then only what changed", async () => {
		expect(await load()).toHaveLength(40);
		expect(reads).toEqual([40]);
		// Pretend that load was long ago: nothing written since
		edit({ lastSync: { seconds: Math.floor(Date.now() / 1000) + 61, nanoseconds: 0 } });
		await new Promise((ok) => setTimeout(ok, 1100));
		expect(await load()).toHaveLength(40);
		expect(reads).toEqual([0, 0]);
	});

	it("follows titles added and removed on another device, and one removed then added again", async () => {
		await load();
		await add("movie_7");
		await remove("tv_3");
		await remove("tv_4");
		await add("tv_4");
		const ids = await load();
		expect(ids).toContain("movie_7");
		expect(ids).toContain("tv_7");
		expect(ids).not.toContain("tv_3");
		expect(ids).toContain("tv_4");
		expect(ids).toHaveLength(40);
		// Saved: the next launch knows it too
		expect(await load()).toEqual(ids);
	});

	it("an old or broken saved copy is read again in full", async () => {
		await load();
		edit({ ids: ["tv_999"], fullAt: Date.now() - TRACKED_IDS_FULL_MS - 1 });
		expect(await load()).toHaveLength(40);
		expect(reads).toEqual([40]);
		localStorage.setItem(CacheKey.TRACKED_IDS + uid, "{oops");
		expect(await load()).toHaveLength(40);
	});

	it("another account never sees this one's titles", async () => {
		await load();
		uid = (await createUserWithEmailAndPassword(getAuth(), `n${Date.now()}@example.com`, "emulator-only")).user.uid;
		expect(await load()).toEqual([]);
		await add("tv_5");
		expect(await load()).toEqual(["tv_5"]);
	});
});
