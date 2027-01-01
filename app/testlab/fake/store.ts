/**
 * In-memory Firestore for the fake-data build (FAKE_DATA=1, see docs/claude/testing.md): documents, queries,
 * listeners, and writes that show up locally at once and are confirmed (or undone) later, as the real SDK does.
 * Pure: no React Native imports, so the unit tests run it in Node.
 */

export class Timestamp {
	constructor(
		readonly seconds: number,
		readonly nanoseconds: number,
	) {}
	static fromMillis(ms: number) {
		const seconds = Math.floor(ms / 1000);
		return new Timestamp(seconds, Math.round((ms - seconds * 1000) * 1e6));
	}
	static fromDate(date: Date) {
		return Timestamp.fromMillis(date.getTime());
	}
	static now() {
		return Timestamp.fromMillis(Date.now());
	}
	toMillis() {
		return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
	}
	toDate() {
		return new Date(this.toMillis());
	}
	isEqual(other: Timestamp) {
		return other instanceof Timestamp && compareValues(this, other) === 0;
	}
	valueOf() {
		return String(this.seconds).padStart(12, "0") + "." + String(this.nanoseconds).padStart(9, "0");
	}
}

export enum FieldOp {
	INCREMENT = "increment",
	DELETE = "delete",
	SERVER_TIME = "serverTime",
	UNION = "union",
}

export class FieldValue {
	constructor(
		readonly op: FieldOp,
		readonly value?: any,
	) {}
}

/** A server time that isn't known yet: orders as `estimate`, reads as null (the SDK's default) */
class PendingTime extends Timestamp {}

export type Data = Record<string, any>;
export enum WriteKind {
	SET = "set",
	MERGE = "merge",
	UPDATE = "update",
	DELETE = "delete",
}
export interface Write {
	path: string;
	kind: WriteKind;
	data?: Data;
}

/** Where documents come from before anything is written */
export interface Seed {
	doc(path: string): Data | undefined;
	/** Every document of a collection */
	all(collection: string): Iterable<[string, Data]>;
	/** Documents whose `field` is `value`, when the seed can find them without `all` */
	where?(collection: string, field: string, value: unknown): Iterable<[string, Data]> | undefined;
}

export class FakeError extends Error {
	constructor(
		readonly code: string,
		message: string,
	) {
		super(`[${code}] ${message}`);
	}
}

const isPlain = (v: unknown): v is Data =>
	!!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

const typeRank = (v: unknown) =>
	v === null ? 0
	: typeof v === "boolean" ? 1
	: typeof v === "number" ? 2
	: v instanceof Timestamp ? 3
	: typeof v === "string" ? 4
	: Array.isArray(v) ? 5
	: 6;

export function compareValues(a: any, b: any): number {
	const rank = typeRank(a) - typeRank(b);
	if (rank) return rank;
	if (a instanceof Timestamp) return a.seconds - b.seconds || a.nanoseconds - b.nanoseconds;
	if (typeof a === "object" && a) {
		const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
		return x < y ? -1 : x > y ? 1 : 0;
	}
	return a < b ? -1 : a > b ? 1 : 0;
}
const same = (a: unknown, b: unknown) => compareValues(a ?? null, b ?? null) === 0;

function resolveValue(next: any, before: any, time: Timestamp): any {
	if (!(next instanceof FieldValue)) {
		if (!isPlain(next)) return next;
		const out: Data = {};
		for (const [k, v] of Object.entries(next)) {
			const value = resolveValue(v, undefined, time);
			if (value !== undefined) out[k] = value;
		}
		return out;
	}
	if (next.op === FieldOp.INCREMENT) return (typeof before === "number" ? before : 0) + next.value;
	if (next.op === FieldOp.SERVER_TIME) return time;
	if (next.op === FieldOp.UNION) {
		const list: unknown[] = Array.isArray(before) ? [...before] : [];
		for (const v of next.value) if (!list.some((x) => same(x, v))) list.push(v);
		return list;
	}
	return undefined;
}

function mergeInto(before: Data | undefined, patch: Data, time: Timestamp): Data {
	const out: Data = { ...before };
	for (const [k, v] of Object.entries(patch)) {
		const value = isPlain(v) ? mergeInto(isPlain(out[k]) ? out[k] : undefined, v, time) : resolveValue(v, out[k], time);
		if (value === undefined) delete out[k];
		else out[k] = value;
	}
	return out;
}

/** What a document holds after one write; undefined = gone */
export function applyWrite(before: Data | undefined, write: Write, time: Timestamp): Data | undefined {
	const data = write.data ?? {};
	switch (write.kind) {
		case WriteKind.DELETE:
			return undefined;
		case WriteKind.SET:
			return resolveValue(data, undefined, time);
		case WriteKind.MERGE:
			return mergeInto(before, data, time);
		case WriteKind.UPDATE: {
			const out: Data = { ...before };
			for (const [path, v] of Object.entries(data)) {
				const keys = path.split(".");
				const last = keys.pop()!;
				let at = out;
				for (const k of keys) at = at[k] = { ...(isPlain(at[k]) ? at[k] : {}) };
				const value = resolveValue(v, at[last], time);
				if (value === undefined) delete at[last];
				else at[last] = value;
			}
			return out;
		}
	}
}

export const ID_FIELD = "__name__";
export enum Op {
	EQ = "==",
	NE = "!=",
	LT = "<",
	LTE = "<=",
	GT = ">",
	GTE = ">=",
	IN = "in",
	NOT_IN = "not-in",
	HAS = "array-contains",
	HAS_ANY = "array-contains-any",
}
export interface QuerySpec {
	collection: string;
	filters: { field: string; op: Op; value: any }[];
	orders: { field: string; desc: boolean }[];
	limit?: number;
	after?: any[];
}
type Row = [id: string, data: Data];

const read = (data: Data, field: string, id: string) =>
	field === ID_FIELD ? id : field.split(".").reduce<any>((v, k) => v?.[k], data);

function matches(value: any, op: Op, want: any): boolean {
	if (value === undefined) return false;
	switch (op) {
		case Op.EQ:
			return same(value, want);
		case Op.NE:
			return !same(value, want);
		case Op.IN:
			return want.some((w: unknown) => same(value, w));
		case Op.NOT_IN:
			return !want.some((w: unknown) => same(value, w));
		case Op.HAS:
			return Array.isArray(value) && value.some((v) => same(v, want));
		case Op.HAS_ANY:
			return Array.isArray(value) && value.some((v) => want.some((w: unknown) => same(v, w)));
	}
	// A range only finds values of its own type
	if (typeRank(value) !== typeRank(want)) return false;
	const c = compareValues(value, want);
	return op === Op.LT ? c < 0 : op === Op.LTE ? c <= 0 : op === Op.GT ? c > 0 : c >= 0;
}

const RANGES = [Op.LT, Op.LTE, Op.GT, Op.GTE, Op.NE, Op.NOT_IN];

export interface Change {
	type: "added" | "modified" | "removed";
	id: string;
	data: Data;
}
interface Listener {
	spec: QuerySpec;
	last: Map<string, Data> | null;
	emit: (rows: Row[], changes: Change[]) => void;
}
interface Pending {
	writes: Write[];
	time: PendingTime;
}

export class FakeStore {
	/** Confirmed state where it differs from the seed (null = deleted) */
	private server = new Map<string, Data | null>();
	private pending: Pending[] = [];
	/** What the app sees: confirmed + its own unconfirmed writes. Collections are copied in when first listed */
	private view = new Map<string, Data | null>();
	private listed = new Map<string, Map<string, Data>>();
	private listeners = new Set<Listener>();

	constructor(private seed: Seed) {}

	private static split(path: string): [string, string] {
		const at = path.lastIndexOf("/");
		return [path.slice(0, at), path.slice(at + 1)];
	}

	private confirmed(path: string): Data | undefined {
		const own = this.server.get(path);
		return own === undefined ? this.seed.doc(path) : (own ?? undefined);
	}

	/** One document; `confirmedOnly`: without the app's own unconfirmed writes (transactions) */
	get(path: string, confirmedOnly = false): Data | undefined {
		if (confirmedOnly) return this.confirmed(path);
		const own = this.view.get(path);
		return own === undefined ? this.confirmed(path) : (own ?? undefined);
	}

	private list(collection: string): Map<string, Data> {
		let docs = this.listed.get(collection);
		if (!docs) {
			docs = new Map(this.seed.all(collection));
			for (const source of [this.server, this.view]) this.overlay(docs, collection, source);
			this.listed.set(collection, docs);
		}
		return docs;
	}

	private overlay(docs: Map<string, Data>, collection: string, source: Map<string, Data | null>) {
		for (const [path, data] of source) {
			const [col, id] = FakeStore.split(path);
			if (col !== collection) continue;
			if (data) docs.set(id, data);
			else docs.delete(id);
		}
	}

	private candidates({ collection, filters }: QuerySpec): Iterable<Row> {
		const ids = filters.find((f) => f.field === ID_FIELD && (f.op === Op.IN || f.op === Op.EQ));
		if (ids) {
			const rows: Row[] = [];
			for (const id of ids.op === Op.IN ? ids.value : [ids.value]) {
				const data = this.get(`${collection}/${id}`);
				if (data) rows.push([id, data]);
			}
			return rows;
		}
		if (!this.listed.has(collection) && this.seed.where) {
			for (const f of filters) {
				const found = f.op === Op.EQ ? this.seed.where(collection, f.field, f.value) : undefined;
				if (!found) continue;
				const docs = new Map(found);
				for (const source of [this.server, this.view]) this.overlay(docs, collection, source);
				return docs;
			}
		}
		return this.list(collection);
	}

	run(spec: QuerySpec): Row[] {
		const range = spec.filters.find((f) => RANGES.includes(f.op));
		const orders = [...spec.orders];
		if (range && !orders.length) orders.push({ field: range.field, desc: false });
		if (!orders.some((o) => o.field === ID_FIELD)) {
			orders.push({ field: ID_FIELD, desc: orders[orders.length - 1]?.desc ?? false });
		}
		let rows: Row[] = [];
		for (const row of this.candidates(spec)) {
			const [id, data] = row;
			if (!spec.filters.every((f) => matches(read(data, f.field, id), f.op, f.value))) continue;
			// A document without an ordered field isn't in the result
			if (orders.some((o) => read(data, o.field, id) === undefined)) continue;
			rows.push(row);
		}
		rows.sort((a, b) => {
			for (const o of orders) {
				const c = compareValues(read(a[1], o.field, a[0]), read(b[1], o.field, b[0]));
				if (c) return o.desc ? -c : c;
			}
			return 0;
		});
		const after = spec.after;
		if (after) {
			rows = rows.filter(([id, data]) => {
				for (let i = 0; i < after.length; i++) {
					const c = compareValues(read(data, orders[i].field, id), after[i]);
					if (c) return orders[i].desc ? c < 0 : c > 0;
				}
				return false;
			});
		}
		return spec.limit === undefined ? rows : rows.slice(0, spec.limit);
	}

	/** Recomputes what the app sees of these documents and tells the listeners */
	private refresh(paths: string[]) {
		const collections = new Set<string>();
		for (const path of new Set(paths)) {
			let data = this.confirmed(path);
			let local = false;
			for (const p of this.pending) {
				for (const w of p.writes) {
					if (w.path !== path) continue;
					data = applyWrite(data, w, p.time);
					local = true;
				}
			}
			if (local) this.view.set(path, data ?? null);
			else this.view.delete(path);
			const [col, id] = FakeStore.split(path);
			collections.add(col);
			const docs = this.listed.get(col);
			if (data) docs?.set(id, data);
			else docs?.delete(id);
		}
		for (const l of [...this.listeners]) if (collections.has(l.spec.collection)) this.notify(l);
	}

	/** Shows the writes at once; returns how they end: confirmed, or undone */
	writeLocal(writes: Write[]): { confirm: () => void; undo: () => void } {
		for (const w of writes) {
			if (w.kind === WriteKind.UPDATE && !this.get(w.path)) {
				throw new FakeError("firestore/not-found", "Some requested document was not found.");
			}
		}
		const now = Timestamp.now();
		const entry: Pending = { writes, time: new PendingTime(now.seconds, now.nanoseconds) };
		this.pending.push(entry);
		const paths = writes.map((w) => w.path);
		this.refresh(paths);
		const end = (confirmed: boolean) => {
			this.pending = this.pending.filter((p) => p !== entry);
			if (confirmed) this.commit(writes);
			else this.refresh(paths);
		};
		return { confirm: () => end(true), undo: () => end(false) };
	}

	/** Writes straight to the server (transactions, Cloud Functions, the saved log) */
	commit(writes: Write[], time = Timestamp.now()) {
		for (const w of writes) this.server.set(w.path, applyWrite(this.confirmed(w.path), w, time) ?? null);
		this.refresh(writes.map((w) => w.path));
	}

	private notify(l: Listener) {
		const rows = this.run(l.spec);
		const before = l.last;
		const changes: Change[] = [];
		const now = new Map(rows);
		for (const [id, data] of before ?? []) if (!now.has(id)) changes.push({ type: "removed", id, data });
		for (const [id, data] of rows) {
			const old = before?.get(id);
			if (!old) changes.push({ type: "added", id, data });
			else if (old !== data) changes.push({ type: "modified", id, data });
		}
		l.last = now;
		if (!before || changes.length) l.emit(rows, changes);
	}

	listen(spec: QuerySpec, emit: Listener["emit"]): () => void {
		const l: Listener = { spec, last: null, emit };
		this.listeners.add(l);
		this.notify(l);
		return () => void this.listeners.delete(l);
	}
}

/** A document as the app reads it: a copy, with server times still on their way as null */
export function readable(data: Data): Data {
	const out: Data = {};
	for (const k of Object.keys(data)) out[k] = data[k] instanceof PendingTime ? null : data[k];
	return out;
}

/** Writes as text for the saved log, and back */
export const packWrites = (writes: Write[]): string =>
	JSON.stringify(writes, function (key, value) {
		// Timestamp.valueOf / toJSON don't get in the way: the raw value is on the holder
		const raw = (this as Data)[key];
		if (raw instanceof Timestamp) return { __ts: [raw.seconds, raw.nanoseconds] };
		if (raw instanceof FieldValue) return { __op: raw.op, value: raw.value };
		return value;
	});
export const revive = (_key: string, value: any): any => {
	if (!value || typeof value !== "object") return value;
	if (Array.isArray(value.__ts)) return new Timestamp(value.__ts[0], value.__ts[1]);
	if (typeof value.__ts === "number") return Timestamp.fromMillis(value.__ts);
	if (value.__op) return new FieldValue(value.__op, value.value);
	return value;
};
export const unpackWrites = (text: string): Write[] => JSON.parse(text, revive);
