import assert from "node:assert/strict";
import { test } from "node:test";
import {
	type Change, type Data, FakeStore, FieldOp, FieldValue, ID_FIELD, Op, packWrites, type QuerySpec, readable,
	type Seed, Timestamp, unpackWrites, WriteKind,
} from "../testlab/fake/store";

const at = (ms: number) => Timestamp.fromMillis(ms);
const docs: Record<string, Data> = {
	a: { n: 1, tags: ["x"], t: at(1000), show: 1 },
	b: { n: 2, tags: ["y", "z"], t: at(3000), show: 2 },
	c: { n: 2, t: at(2000), show: 1, deep: { k: 1, other: 2 } },
	d: { n: 3, show: 1 },
};
const seed = (): Seed => ({
	doc: (path) => docs[path.slice(2)],
	all: (col) => (col === "c" ? Object.entries(docs) : []),
});
const q = (patch: Partial<QuerySpec>): QuerySpec => ({ collection: "c", filters: [], orders: [], ...patch });
const ids = (store: FakeStore, spec: Partial<QuerySpec>) => store.run(q(spec)).map(([id]) => id);

test("filters, and the documents they leave out", () => {
	const s = new FakeStore(seed());
	assert.deepEqual(ids(s, { filters: [{ field: "n", op: Op.EQ, value: 2 }] }), ["b", "c"]);
	assert.deepEqual(ids(s, { filters: [{ field: "t", op: Op.GT, value: at(1000) }] }), ["c", "b"]);
	assert.deepEqual(ids(s, { filters: [{ field: "tags", op: Op.HAS_ANY, value: ["z", "q"] }] }), ["b"]);
	assert.deepEqual(ids(s, { filters: [{ field: ID_FIELD, op: Op.IN, value: ["d", "nope", "a"] }] }), ["a", "d"]);
	assert.deepEqual(ids(s, { filters: [{ field: "n", op: Op.GT, value: "text" }] }), []);
});

test("order, limit and paging after a value and an id", () => {
	const s = new FakeStore(seed());
	const orders = [{ field: "n", desc: true }, { field: ID_FIELD, desc: true }];
	assert.deepEqual(ids(s, { orders }), ["d", "c", "b", "a"]);
	assert.deepEqual(ids(s, { orders, limit: 2 }), ["d", "c"]);
	assert.deepEqual(ids(s, { orders, after: [2, "c"] }), ["b", "a"]);
	// Without the ordered field: not in the result
	assert.deepEqual(ids(s, { orders: [{ field: "t", desc: false }] }), ["a", "c", "b"]);
});

test("a local write shows at once, its server time reads as null until confirmed", () => {
	const s = new FakeStore(seed());
	const end = s.writeLocal([{ path: "c/a", kind: WriteKind.UPDATE, data: { n: new FieldValue(FieldOp.INCREMENT, 5), t: new FieldValue(FieldOp.SERVER_TIME) } }]);
	assert.equal(s.get("c/a")!.n, 6);
	assert.equal(readable(s.get("c/a")!).t, null);
	assert.equal(s.get("c/a", true)!.n, 1);
	end.confirm();
	assert.equal(s.get("c/a", true)!.n, 6);
	assert.ok(readable(s.get("c/a")!).t instanceof Timestamp);
});

test("a refused write is undone, a later one stays", () => {
	const s = new FakeStore(seed());
	s.run(q({}));
	const first = s.writeLocal([{ path: "c/a", kind: WriteKind.MERGE, data: { n: 50 } }]);
	const second = s.writeLocal([{ path: "c/a", kind: WriteKind.MERGE, data: { extra: true } }]);
	first.undo();
	second.confirm();
	assert.deepEqual([s.get("c/a")!.n, s.get("c/a")!.extra], [1, true]);
	assert.deepEqual(ids(s, { filters: [{ field: "n", op: Op.EQ, value: 50 }] }), []);
});

test("merge keeps, set replaces, dotted update and delete field", () => {
	const s = new FakeStore(seed());
	s.commit([{ path: "c/c", kind: WriteKind.MERGE, data: { deep: { k: 9 } } }]);
	assert.deepEqual(s.get("c/c")!.deep, { k: 9, other: 2 });
	s.commit([{ path: "c/c", kind: WriteKind.UPDATE, data: { "deep.k": new FieldValue(FieldOp.DELETE), tags: new FieldValue(FieldOp.UNION, ["x", "x"]) } }]);
	assert.deepEqual([s.get("c/c")!.deep, s.get("c/c")!.tags], [{ other: 2 }, ["x"]]);
	s.commit([{ path: "c/c", kind: WriteKind.SET, data: { n: 0 } }]);
	assert.deepEqual(s.get("c/c"), { n: 0 });
	assert.throws(() => s.writeLocal([{ path: "c/none", kind: WriteKind.UPDATE, data: {} }]), /not-found/);
});

test("a listener hears added, modified and removed, and nothing when nothing changed", () => {
	const s = new FakeStore(seed());
	const heard: Change[][] = [];
	const stop = s.listen(q({ filters: [{ field: "n", op: Op.EQ, value: 2 }] }), (_rows, changes) => heard.push(changes));
	s.commit([{ path: "c/a", kind: WriteKind.MERGE, data: { n: 2 } }]);
	s.commit([{ path: "c/a", kind: WriteKind.MERGE, data: { extra: 1 } }]);
	s.commit([{ path: "c/b", kind: WriteKind.DELETE }]);
	s.commit([{ path: "c/d", kind: WriteKind.MERGE, data: { extra: 1 } }]);
	stop();
	s.commit([{ path: "c/c", kind: WriteKind.DELETE }]);
	assert.deepEqual(heard.map((c) => c.map((x) => `${x.type} ${x.id}`)), [["added b", "added c"], ["added a"], ["modified a"], ["removed b"]]);
});

test("the seed's shortcut for one title agrees with the whole collection", () => {
	const withShortcut: Seed = { ...seed(), where: (_c, f, v) => (f === "show" ? Object.entries(docs).filter(([, d]) => d.show === v) : undefined) };
	const spec = { filters: [{ field: "show", op: Op.EQ, value: 1 }] };
	for (const s of [new FakeStore(seed()), new FakeStore(withShortcut)]) {
		s.commit([{ path: "c/a", kind: WriteKind.DELETE }, { path: "c/new", kind: WriteKind.SET, data: { show: 1 } }, { path: "c/d", kind: WriteKind.MERGE, data: { show: 2 } }]);
		assert.deepEqual(ids(s, spec), ["c", "new"]);
	}
});

test("writes survive being saved as text", () => {
	const s = new FakeStore(seed());
	s.commit(unpackWrites(packWrites([{ path: "c/a", kind: WriteKind.UPDATE, data: { n: new FieldValue(FieldOp.INCREMENT, 1), t: at(5500), list: [{ when: at(7) }] } }])));
	const a = s.get("c/a")!;
	assert.deepEqual([a.n, a.t.toMillis(), a.list[0].when.toMillis()], [2, 5500, 7]);
});
