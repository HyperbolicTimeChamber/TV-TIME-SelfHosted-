/**
 * The Home filter's one-type query (hooks/trackingStore) against the Firebase emulators with the real
 * firestore.rules: npm run test:emulator (repo root). Skipped otherwise. It shows what the query returns and
 * that the rules let it through; the emulator doesn't check indexes. Equality filters ordered by document id
 * are served by the automatic single-field indexes
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	connectAuthEmulator,
	createUserWithEmailAndPassword,
	getAuth,
	signOut,
} from "firebase/auth";
import {
	connectFirestoreEmulator,
	doc,
	getFirestore,
	serverTimestamp,
	setDoc,
	Timestamp,
	writeBatch,
} from "firebase/firestore";
import "../../src/firebase";
import { MediaType, WatchStatus } from "@app/enums";
import {
	requestTrackingType,
	subscribeTracking,
	type TrackingState,
} from "@app/hooks/trackingStore";

const FS = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;

describe.skipIf(!FS || !AUTH)(
	"One type's active titles (Firebase emulators)",
	{ timeout: 60_000 },
	() => {
		let uid = "";
		let state: TrackingState | null = null;
		let off = () => {};
		const fields = (id: string, priority: number, status = WatchStatus.WATCHING) => ({
			tmdbId: Number(id.split("_")[1]),
			mediaType: id.split("_")[0],
			status,
			priorityDate: Timestamp.fromMillis(priority),
			updatedAt: serverTimestamp(),
		});
		const tracking = (id: string) => doc(getFirestore(), "users", uid, "tracking", id);
		const until = async (ok: () => boolean) => {
			for (let i = 0; i < 100 && !ok(); i++) await new Promise((done) => setTimeout(done, 100));
			expect(ok()).toBe(true);
		};
		const movies = () => (state?.extra ?? []).filter((d) => d.mediaType === MediaType.MOVIE);

		beforeAll(async () => {
			connectAuthEmulator(getAuth(), `http://${AUTH}`, { disableWarnings: true });
			const [host, port] = FS!.split(":");
			connectFirestoreEmulator(getFirestore(), host, Number(port));
			uid = (
				await createUserWithEmailAndPassword(
					getAuth(),
					`f${Date.now()}@example.com`,
					"emulator-only",
				)
			).user.uid;
			const batch = writeBatch(getFirestore());
			// 60 shows above everything; 205 active movies below them (two query pages), 2 finished ones
			for (let i = 1; i <= 60; i++) batch.set(tracking(`tv_${i}`), fields(`tv_${i}`, 10_000 + i));
			for (let i = 1; i <= 205; i++) batch.set(tracking(`movie_${i}`), fields(`movie_${i}`, i));
			for (let i = 301; i <= 302; i++) {
				batch.set(tracking(`movie_${i}`), fields(`movie_${i}`, i, WatchStatus.COMPLETED));
			}
			await batch.commit();
			localStorage.clear();
			off = subscribeTracking(uid, (next) => (state = next));
			await until(() => state?.loading === false);
		});
		afterAll(async () => {
			off();
			await signOut(getAuth());
		});

		it("returns every active movie, past the loaded pages", async () => {
			expect(state!.hasMore).toBe(true);
			expect(state!.docs.every((d) => d.mediaType === MediaType.TV)).toBe(true);
			await requestTrackingType(uid, MediaType.MOVIE);
			await until(() => movies().length === 205);
			expect(state!.typed.movie).toEqual({ ready: true, loading: false, failed: false });
		});

		it("then follows changes through the pages' listener", async () => {
			await setDoc(
				tracking("movie_7"),
				{ status: WatchStatus.COMPLETED, updatedAt: serverTimestamp() },
				{ merge: true },
			);
			await until(() => movies().find((d) => d.id === "movie_7")?.status === WatchStatus.COMPLETED);
		});
	},
);
