/** @react-native-firebase/firestore, answered from memory */
import { seed } from "./data";
import { isHanging, latency, prepared, refuses, saveLog, sleep, traced } from "./net";
import { ownWork } from "./ownWork";
import {
	type Change,
	type Data,
	FakeError,
	FakeStore,
	FieldOp,
	FieldValue,
	ID_FIELD,
	Op,
	packWrites,
	type QuerySpec,
	readable,
	Timestamp,
	unpackWrites,
	type Write,
	WriteKind,
} from "./store";

export { Timestamp, FieldValue };

const store = new FakeStore(seed);
/** Opened before: then the SDK has documents saved on the phone */
let openedBefore = false;
const ready = prepared.then((log) => {
	openedBefore = log.length > 0;
	for (const text of log) store.commit(unpackWrites(text));
});

const db = { app: { name: "[DEFAULT]" }, type: "fake" };
type Db = typeof db;
export const getFirestore = (): Db => db;
export const initializeFirestore = async () => db;
export const connectFirestoreEmulator = () => undefined;

interface DocRef {
	id: string;
	path: string;
	firestore: Db;
	kind: "doc";
}
interface ColRef {
	id: string;
	path: string;
	firestore: Db;
	kind: "collection";
}
interface Query {
	spec: QuerySpec;
	kind: "query";
}
type Source = Db | DocRef | ColRef;

const join = (base: Source, parts: string[]) => [...("path" in base ? [base.path] : []), ...parts].join("/");
const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const makeId = () => Array.from({ length: 20 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");

export function doc(base: Source, ...parts: string[]): DocRef {
	const path = join(base, parts.length ? parts : [makeId()]);
	return { id: lastPart(path), path, firestore: db, kind: "doc" };
}
export function collection(base: Source, ...parts: string[]): ColRef {
	const path = join(base, parts);
	return { id: lastPart(path), path, firestore: db, kind: "collection" };
}

type Constraint = (spec: QuerySpec) => void;
const fieldName = (f: unknown) => (typeof f === "string" ? f : ID_FIELD);
export const documentId = () => ({ documentId: true });
export const where =
	(field: unknown, op: string, value: any): Constraint =>
	(s) =>
		void s.filters.push({ field: fieldName(field), op: op as Op, value });
export const orderBy =
	(field: unknown, direction = "asc"): Constraint =>
	(s) =>
		void s.orders.push({ field: fieldName(field), desc: direction === "desc" });
export const limit =
	(n: number): Constraint =>
	(s) =>
		void (s.limit = n);
export const startAfter =
	(...values: any[]): Constraint =>
	(s) => {
		const [first] = values;
		if (first?.ref?.kind !== "doc") {
			s.after = values;
			return;
		}
		// After a document: its value of every ordered field, then its id
		const data = first.data() ?? {};
		const fields = s.orders.length ? s.orders.map((o) => o.field) : s.filters.filter((f) => f.op.includes(">") || f.op.includes("<")).slice(0, 1).map((f) => f.field);
		s.after = [...fields.map((f) => (f === ID_FIELD ? first.id : data[f])), ...(fields.includes(ID_FIELD) ? [] : [first.id])];
	};
const specOf = (from: ColRef | Query): QuerySpec =>
	from.kind === "query" ? from.spec : { collection: from.path, filters: [], orders: [] };
export function query(from: ColRef | Query, ...constraints: Constraint[]): Query {
	const base = specOf(from);
	const spec = { ...base, filters: [...base.filters], orders: [...base.orders] };
	constraints.forEach((c) => c(spec));
	return { spec, kind: "query" };
}

const snapshot = (path: string, data: Data | undefined, fromCache: boolean) => ({
	id: lastPart(path),
	ref: { id: lastPart(path), path, firestore: db, kind: "doc" as const },
	exists: () => data !== undefined,
	data: () => data && readable(data),
	get: (field: string) => data && readable(data)[field],
	metadata: { fromCache, hasPendingWrites: false },
});
function querySnapshot(spec: QuerySpec, rows: [string, Data][], changes: Change[], fromCache: boolean) {
	const one = (id: string, data: Data) => snapshot(`${spec.collection}/${id}`, data, fromCache);
	const docs = rows.map(([id, data]) => one(id, data));
	return {
		docs,
		size: docs.length,
		empty: !docs.length,
		forEach: (fn: (d: (typeof docs)[number]) => void) => docs.forEach(fn),
		docChanges: () => changes.map((c) => ({ type: c.type, doc: one(c.id, c.data) })),
		metadata: { fromCache, hasPendingWrites: false },
	};
}
export class QueryDocumentSnapshot {}

const unavailable = () =>
	new FakeError("firestore/unavailable", "The service is currently unavailable. This is most likely a transient condition.");
/** A round trip to the server */
async function trip(what = "") {
	await ready;
	const hanging = isHanging();
	await traced(`read ${what}`, () => sleep(latency()));
	if (hanging) throw unavailable();
}

/** Documents this phone has seen (getDocFromCache) */
const seen = new Set<string>();

export async function getDocFromServer(ref: DocRef) {
	await trip(ref.path);
	seen.add(ref.path);
	return snapshot(ref.path, store.get(ref.path), false);
}
export const getDoc = getDocFromServer;
export async function getDocFromCache(ref: DocRef) {
	await ready;
	const data = store.get(ref.path);
	if (!openedBefore && !seen.has(ref.path)) throw unavailable();
	return snapshot(ref.path, data, true);
}
function runQuery(from: ColRef | Query, fromCache: boolean) {
	const spec = specOf(from);
	const rows = ownWork(() => store.run(spec));
	for (const [id] of rows) seen.add(`${spec.collection}/${id}`);
	return querySnapshot(spec, rows, rows.map(([id, data]) => ({ type: "added", id, data })), fromCache);
}
export async function getDocsFromServer(from: ColRef | Query) {
	await trip(specOf(from).collection);
	return runQuery(from, false);
}
export const getDocs = getDocsFromServer;
export async function getDocsFromCache(from: ColRef | Query) {
	await ready;
	return openedBefore ? runQuery(from, true) : querySnapshot(specOf(from), [], [], true);
}
export async function getCountFromServer(from: ColRef | Query) {
	await trip(`count ${specOf(from).collection}`);
	const count = ownWork(() => store.run(specOf(from)).length);
	return { data: () => ({ count }) };
}

export function onSnapshot(target: DocRef | ColRef | Query, ...rest: any[]): () => void {
	const args = rest.filter((a) => typeof a === "function" || typeof a?.next === "function");
	const next = typeof args[0] === "function" ? args[0] : args[0].next.bind(args[0]);
	let stop: (() => void) | null = null;
	let stopped = false;
	const start = () => {
		if (stopped) return;
		if (target.kind === "doc") {
			const spec: QuerySpec = {
				collection: target.path.slice(0, target.path.lastIndexOf("/")),
				filters: [{ field: ID_FIELD, op: Op.EQ, value: target.id }],
				orders: [],
			};
			stop = store.listen(spec, (rows) => {
				seen.add(target.path);
				next(snapshot(target.path, rows[0]?.[1], false));
			});
		} else {
			const spec = specOf(target);
			stop = store.listen(spec, (rows, changes) => next(querySnapshot(spec, rows, changes, false)));
		}
	};
	// No answer: a listener keeps waiting, it doesn't fail
	const attempt = () => void trip(`listen ${target.kind === "doc" ? target.path : specOf(target).collection}`).then(start, () => !stopped && attempt());
	attempt();
	return () => {
		stopped = true;
		stop?.();
	};
}

/** Writes reach the server one after the other, as the SDK sends them */
let sending: Promise<unknown> = ready;
function send(writes: Write[]): Promise<void> {
	let end: ReturnType<FakeStore["writeLocal"]>;
	const shown = ready.then(() => void (end = store.writeLocal(writes)));
	const refused = refuses();
	const text = packWrites(writes);
	// Saved on the phone first: closed now, the app still sends it next time
	if (!refused) shown.then(() => saveLog(text)).catch(() => undefined);
	const sent = Promise.all([shown, sending]).then(async () => {
		await sleep(latency());
		if (refused) {
			end.undo();
			throw new FakeError("firestore/permission-denied", "The caller does not have permission to execute the specified operation.");
		}
		end.confirm();
	});
	sending = sent.catch(() => undefined);
	return sent;
}

const setWrite = (ref: DocRef, data: Data, options?: { merge?: boolean }): Write => ({
	path: ref.path,
	kind: options?.merge ? WriteKind.MERGE : WriteKind.SET,
	data,
});
const updateWrite = (ref: DocRef, args: any[]): Write => {
	const data: Data = args.length === 1 ? args[0] : {};
	if (args.length > 1) for (let i = 0; i < args.length; i += 2) data[args[i]] = args[i + 1];
	return { path: ref.path, kind: WriteKind.UPDATE, data };
};
export const setDoc = (ref: DocRef, data: Data, options?: { merge?: boolean }) => send([setWrite(ref, data, options)]);
export const updateDoc = (ref: DocRef, ...args: any[]) => send([updateWrite(ref, args)]);
export const deleteDoc = (ref: DocRef) => send([{ path: ref.path, kind: WriteKind.DELETE }]);
export async function addDoc(to: ColRef, data: Data) {
	const ref = doc(to);
	await setDoc(ref, data);
	return ref;
}

function writer(writes: Write[]) {
	const self = {
		set: (ref: DocRef, data: Data, options?: { merge?: boolean }) => (writes.push(setWrite(ref, data, options)), self),
		update: (ref: DocRef, ...args: any[]) => (writes.push(updateWrite(ref, args)), self),
		delete: (ref: DocRef) => (writes.push({ path: ref.path, kind: WriteKind.DELETE }), self),
	};
	return self;
}
export function writeBatch(_db?: Db) {
	const writes: Write[] = [];
	return Object.assign(writer(writes), { commit: () => send(writes) });
}
/** Writes by the server itself: seen once they arrive */
export async function serverWrites(writes: Write[]) {
	store.commit(writes);
	await saveLog(packWrites(writes));
}
export const serverDoc = (path: string) => store.get(path, true);

/** Reads and writes on the server: nothing shows until it's through, and it fails without a connection */
export async function runTransaction<T>(_db: Db, update: (tx: any) => Promise<T>): Promise<T> {
	await trip();
	const writes: Write[] = [];
	const tx = Object.assign(writer(writes), {
		get: async (ref: DocRef) => snapshot(ref.path, store.get(ref.path, true), false),
	});
	const result = await update(tx);
	if (refuses()) {
		await trip();
		throw unavailable();
	}
	await trip();
	for (const w of writes) {
		if (w.kind === WriteKind.UPDATE && !store.get(w.path, true)) {
			throw new FakeError("firestore/not-found", "Some requested document was not found.");
		}
	}
	await serverWrites(writes);
	return result;
}

export const serverTimestamp = () => new FieldValue(FieldOp.SERVER_TIME);
export const increment = (n: number) => new FieldValue(FieldOp.INCREMENT, n);
export const deleteField = () => new FieldValue(FieldOp.DELETE);
export const arrayUnion = (...values: unknown[]) => new FieldValue(FieldOp.UNION, values);
