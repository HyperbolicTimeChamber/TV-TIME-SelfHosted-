/**
 * The Home filter's per-type sets (hooks/trackingStore) against a hand-made Firestore: what's read,
 * what's saved, what a restart shows. The query itself runs against the emulator in
 * tests/emulator/typeQuery.test.ts
 */
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CacheKey, MediaType, WatchStatus } from "@app/enums";
import type { TrackingDoc, TrackingState } from "@app/hooks/trackingStore";

type Constraint = { kind: string; field?: unknown; op?: string; value?: unknown; n?: number };
type Q = { path: string; constraints: Constraint[] };
type Row = Record<string, unknown>;

const fake = vi.hoisted(() => {
	class Ts {
		constructor(
			public seconds: number,
			public nanoseconds: number,
		) {}
		toMillis() {
			return this.seconds * 1000 + this.nanoseconds / 1e6;
		}
		static fromMillis(ms: number) {
			return new Ts(Math.floor(ms / 1000), (ms % 1000) * 1e6);
		}
	}
	return {
		Ts,
		server: new Map<string, Row>(),
		/** Docs each query returned, by kind: what's billed */
		reads: { pages: [] as number[], typed: [] as number[] },
		listeners: [] as Array<{ q: Q; next: (snap: unknown) => void }>,
		offline: false,
		/** Held type queries, answered by hand */
		gate: null as null | Promise<void>,
	};
});

vi.mock("@react-native-firebase/firestore", () => {
	const millis = (v: unknown) => (v as { toMillis: () => number })?.toMillis?.() ?? 0;
	const run = (q: Q) => {
		let rows = [...fake.server].map(([id, data]) => ({ id, ...data }) as Row & { id: string });
		if (q.path !== "tracking") return [];
		for (const c of q.constraints) {
			if (c.kind !== "where") continue;
			rows = rows.filter((r) =>
				c.op === "in"
					? (c.value as unknown[]).includes(r[c.field as string])
					: c.op === "=="
						? r[c.field as string] === c.value
						: millis(r[c.field as string]) > millis(c.value),
			);
		}
		const order = q.constraints.find((c) => c.kind === "orderBy")?.field;
		const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
		if (order === "__name__") rows.sort(byId);
		else
			rows.sort((a, b) => millis(b[order as string]) - millis(a[order as string]) || -byId(a, b));
		const after = q.constraints.find((c) => c.kind === "startAfter");
		if (after) {
			const id = after.value as string;
			const at = rows.findIndex((r) => r.id === id);
			rows = rows.slice(at + 1);
		}
		const max = q.constraints.find((c) => c.kind === "limit")?.n;
		return max ? rows.slice(0, max) : rows;
	};
	const snap = (rows: Array<Row & { id: string }>) => ({
		docs: rows.map(({ id, ...data }) => ({ id, data: () => data })),
	});
	return {
		Timestamp: fake.Ts,
		getFirestore: () => ({}),
		doc: () => ({}),
		collection: (_: unknown, path: string) => ({ path }),
		query: (col: { path: string }, ...constraints: Constraint[]) => ({
			path: col.path,
			constraints,
		}),
		where: (field: string, op: string, value: unknown) => ({ kind: "where", field, op, value }),
		orderBy: (field: string) => ({ kind: "orderBy", field }),
		documentId: () => "__name__",
		limit: (n: number) => ({ kind: "limit", n }),
		// The pages' cursor is (priorityDate, id), the type query's the id alone
		startAfter: (...values: unknown[]) => ({
			kind: "startAfter",
			value: values[values.length - 1],
		}),
		getDocs: async (q: Q) => {
			if (fake.offline) throw new Error("unavailable");
			const rows = run(q);
			fake.reads.pages.push(rows.length);
			return snap(rows);
		},
		getDocsFromServer: async (q: Q) => {
			if (fake.offline) throw new Error("unavailable");
			const rows = run(q);
			fake.reads.typed.push(rows.length);
			await fake.gate;
			return snap(rows);
		},
		onSnapshot: (q: Q, next: (s: unknown) => void) => {
			const entry = { q, next };
			fake.listeners.push(entry);
			const rows = run(q);
			queueMicrotask(() =>
				next({ docChanges: () => snap(rows).docs.map((doc) => ({ type: "added", doc })) }),
			);
			return () => void fake.listeners.splice(fake.listeners.indexOf(entry), 1);
		},
	};
});

let clock = 1_000_000;
const stamp = () => new fake.Ts(++clock, 0);
const UID = "u1";

const doc = (id: string, priority: number, patch: Row = {}): Row => ({
	tmdbId: Number(id.split("_")[1]),
	mediaType: id.split("_")[0],
	status: WatchStatus.WATCHING,
	priorityDate: new fake.Ts(priority, 0),
	updatedAt: stamp(),
	...patch,
});

/** A write anywhere: the server takes it and every open listener hears of it */
function write(id: string, patch: Row) {
	const data = { ...fake.server.get(id), ...patch, updatedAt: stamp() } as Row;
	fake.server.set(id, data);
	for (const l of fake.listeners.filter((x) => x.q.path === "tracking")) {
		l.next({ docChanges: () => [{ type: "modified", doc: { id, data: () => data } }] });
	}
}

const tick = (ms = 700) => vi.advanceTimersByTimeAsync(ms);

/** One app launch: a fresh store module over the same device storage */
async function launch() {
	vi.resetModules();
	fake.listeners.length = 0;
	const store = await import("@app/hooks/trackingStore");
	let state!: TrackingState;
	const off = store.subscribeTracking(UID, (s) => (state = s));
	await tick();
	const ids = (docs: TrackingDoc[]) => docs.map((d) => d.id).sort();
	return {
		store,
		off,
		state: () => state,
		shown: (type: MediaType) =>
			ids(
				[...state.docs, ...state.extra].filter(
					(d) => d.mediaType === type && d.status !== WatchStatus.COMPLETED,
				),
			),
		extra: () => ids(state.extra),
		pick: async (type: MediaType) => {
			await store.requestTrackingType(UID, type);
			await tick();
		},
	};
}

/** The ids saved for a type */
function saved(type: MediaType): string[] {
	const prefix = `${CacheKey.TRACKING_TYPE_PAGE}${UID}_${type}_`;
	return Object.keys(localStorage)
		.filter((k) => k.startsWith(prefix))
		.flatMap((k) => (JSON.parse(localStorage.getItem(k)!) as { id: string }[]).map((d) => d.id))
		.sort();
}
const savedPages = () =>
	Object.keys(localStorage)
		.filter((k) => k.startsWith(CacheKey.TRACKING_PAGE))
		.sort()
		.map((k) => localStorage.getItem(k));

describe("Home filter: per-type sets", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
		vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
		localStorage.clear();
		fake.server.clear();
		fake.offline = false;
		fake.gate = null;
		fake.reads.pages.length = 0;
		fake.reads.typed.length = 0;
		// 60 shows above the only two movies: both movies sit past the first page of 50
		for (let i = 1; i <= 60; i++) fake.server.set(`tv_${i}`, doc(`tv_${i}`, 10_000 - i));
		fake.server.set("movie_100", doc("movie_100", 5));
		fake.server.set("movie_101", doc("movie_101", 4));
		fake.server.set("movie_102", doc("movie_102", 3, { status: WatchStatus.COMPLETED }));
	});

	it("a movie past the first 50 titles shows, from one query of the active movies", async () => {
		const app = await launch();
		expect(app.state().hasMore).toBe(true);
		expect(app.shown(MediaType.MOVIE)).toEqual([]);
		await app.pick(MediaType.MOVIE);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
		expect(app.state().typed.movie).toEqual({ ready: true, loading: false, failed: false });
		expect(fake.reads.typed).toEqual([2]);
		await app.pick(MediaType.MOVIE);
		expect(fake.reads.typed).toEqual([2]);
	});

	it("with no pages left the pages have everything: no query", async () => {
		for (let i = 11; i <= 60; i++) fake.server.delete(`tv_${i}`);
		const app = await launch();
		await app.pick(MediaType.MOVIE);
		expect(fake.reads.typed).toEqual([]);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
	});

	it("the pages' saved copy is the same after a filtered session", async () => {
		const app = await launch();
		const before = savedPages();
		await app.pick(MediaType.MOVIE);
		expect(savedPages()).toEqual(before);
		expect(app.state().docs).toHaveLength(50);
		expect(saved(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
	});

	it("a mark takes a movie out of the saved set, it stays gone after a restart, and unwatch brings it back", async () => {
		let app = await launch();
		await app.pick(MediaType.MOVIE);
		write("movie_100", { status: WatchStatus.COMPLETED });
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_101"]);
		expect(saved(MediaType.MOVIE)).toEqual(["movie_101"]);

		app = await launch();
		await app.pick(MediaType.MOVIE);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_101"]);
		expect(fake.reads.typed).toEqual([2]);

		write("movie_100", { status: WatchStatus.WATCHING });
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
		expect(saved(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
	});

	it("changes from another device beyond the loaded pages: edited, added, removed", async () => {
		const app = await launch();
		await app.pick(MediaType.MOVIE);
		write("movie_101", { nextEpisodeName: "changed" });
		write("movie_103", doc("movie_103", 2));
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101", "movie_103"]);
		expect(app.state().extra.find((d) => d.id === "movie_101")?.nextEpisodeName).toBe("changed");
		app.store.removeTrackingLocal(UID, 100);
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_101", "movie_103"]);
		expect(saved(MediaType.MOVIE)).toEqual(["movie_101", "movie_103"]);
	});

	it("a saved set is kept current also by a session that never uses the filter", async () => {
		let app = await launch();
		await app.pick(MediaType.MOVIE);
		app = await launch();
		write("movie_100", { status: WatchStatus.COMPLETED });
		await tick();
		expect(app.state().extra).toEqual([]);
		expect(saved(MediaType.MOVIE)).toEqual(["movie_101"]);
	});

	it("a saved set behind the pages' sync point is dropped and queried again", async () => {
		let app = await launch();
		await app.pick(MediaType.MOVIE);
		const key = `${CacheKey.TRACKING_TYPE_SYNC}${UID}_${MediaType.MOVIE}`;
		const sync = JSON.parse(localStorage.getItem(key)!);
		localStorage.setItem(
			key,
			JSON.stringify({ ...sync, syncedTo: { seconds: 1, nanoseconds: 0 } }),
		);
		app = await launch();
		expect(localStorage.getItem(key)).toBeNull();
		await app.pick(MediaType.MOVIE);
		expect(fake.reads.typed).toEqual([2, 2]);
	});

	it("the next day the saved set shows at once and is queried again", async () => {
		let app = await launch();
		await app.pick(MediaType.MOVIE);
		fake.server.delete("movie_101");
		vi.setSystemTime(new Date("2026-03-11T12:00:00Z"));
		app = await launch();
		let answer!: () => void;
		fake.gate = new Promise((ok) => (answer = ok));
		const picked = app.store.requestTrackingType(UID, MediaType.MOVIE);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
		expect(app.state().typed.movie).toEqual({ ready: true, loading: true, failed: false });
		answer();
		await picked;
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100"]);
	});

	it("a change made while the query is out isn't lost", async () => {
		const app = await launch();
		let answer!: () => void;
		fake.gate = new Promise((ok) => (answer = ok));
		const picked = app.store.requestTrackingType(UID, MediaType.MOVIE);
		write("movie_100", { status: WatchStatus.COMPLETED });
		answer();
		await picked;
		await tick();
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_101"]);
	});

	it("offline with nothing saved: failed, not ready; a later try loads it", async () => {
		const app = await launch();
		fake.offline = true;
		await app.pick(MediaType.MOVIE);
		expect(app.state().typed.movie).toEqual({ ready: false, loading: false, failed: true });
		expect(saved(MediaType.MOVIE)).toEqual([]);
		fake.offline = false;
		await app.pick(MediaType.MOVIE);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
	});

	it("offline, the saved set shows", async () => {
		let app = await launch();
		await app.pick(MediaType.MOVIE);
		fake.offline = true;
		app = await launch();
		await app.pick(MediaType.MOVIE);
		expect(app.shown(MediaType.MOVIE)).toEqual(["movie_100", "movie_101"]);
	});

	it("a mark from an alert with the app closed changes the saved set too", async () => {
		const app = await launch();
		await app.pick(MediaType.MOVIE);
		app.off();
		await app.store.patchSavedTracking(UID, "movie_100", { status: WatchStatus.COMPLETED });
		expect(saved(MediaType.MOVIE)).toEqual(["movie_101"]);
	});

	it("an added title joins its type's set at once", async () => {
		const app = await launch();
		await app.pick(MediaType.MOVIE);
		app.store.upsertTrackingLocal(UID, {
			id: "movie_200",
			...doc("movie_200", 20_000),
		} as unknown as TrackingDoc);
		await tick();
		expect(app.shown(MediaType.MOVIE)).toContain("movie_200");
		expect(saved(MediaType.MOVIE)).toContain("movie_200");
	});

	it("sign-out clears the saved sets", async () => {
		const app = await launch();
		await app.pick(MediaType.MOVIE);
		await app.store.clearTrackingTypes(UID);
		await tick();
		expect(saved(MediaType.MOVIE)).toEqual([]);
		expect(Object.keys(localStorage).filter((k) => k.startsWith("tracking_type"))).toEqual([]);
	});
});
