/** sameData must agree with comparing the two stableStringify strings, its definition */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { sameData, stableStringify } from "../src/shared/stableStringify";

const agree = (a: unknown, b: unknown) =>
  assert.equal(sameData(a, b), stableStringify(a) === stableStringify(b), `${stableStringify(a)} / ${stableStringify(b)}`);

class Point {
  constructor(public x: unknown = 1) {}
  toJSON() {
    return "point";
  }
}
const fn = () => 1;
const hole = new Array(1);

const EDGES: unknown[] = [
  undefined, null, NaN, Infinity, -Infinity, 0, -0, 1, "", "1", "null", true, false, fn, Symbol("s"),
  [], [undefined], [null], [NaN], hole, [fn], [1, undefined], [1, , 3], [1, null, 3], new Array(2), [[]], [[undefined]],
  {}, { a: undefined }, { a: null }, { a: NaN }, { a: fn }, { a: 1, b: 2 }, { b: 2, a: 1 }, { 0: 1 }, [1],
  new Date(0), new Date(1), new Timestamp(1, 2), new Timestamp(1, 3), { _seconds: 1, _nanoseconds: 2 },
  FieldValue.delete(), FieldValue.serverTimestamp(), FieldValue.increment(1), FieldValue.increment(2),
  new Point(), new Point(2), { x: 1 }, new Map([[1, 2]]), new Number(5), Buffer.from([1]),
  JSON.parse('{"__proto__": 1}'), Object.create({ inherited: 1 }), Object.defineProperty({}, "hidden", { value: 1 }),
];

test("edge values, every pair, bare and nested", () => {
  for (const a of EDGES) {
    for (const b of EDGES) {
      agree(a, b);
      agree([a], [b]);
      agree({ k: a }, { k: b });
      agree({ k: a, z: 1 }, { z: 1 });
    }
  }
});

test("random documents against their reordered and mutated copies", () => {
  let seed = 7;
  const int = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const build = (depth: number): unknown => {
    const kind = depth > 3 ? 0 : int(4);
    if (kind === 0 || kind === 1) return EDGES[int(EDGES.length)];
    const values = Array.from({ length: int(4) }, () => build(depth + 1));
    return kind === 2 ? values : Object.fromEntries(values.map((v) => ["abcd"[int(4)], v]));
  };
  const vary = (v: unknown): unknown => {
    if (int(12) === 0) return build(2);
    if (Array.isArray(v)) return v.map(vary);
    if (!v || Object.getPrototypeOf(v) !== Object.prototype) return v;
    const entries = Object.entries(v).map(([k, x]) => [k, vary(x)]);
    return Object.fromEntries(int(2) ? entries.reverse() : entries);
  };
  let same = 0;
  for (let i = 0; i < 20_000; i++) {
    const a = build(0);
    const b = int(3) ? vary(a) : build(0);
    agree(a, b);
    if (sameData(a, b)) same++;
  }
  // Both answers well represented
  assert.ok(same > 4000 && same < 16_000, `${same}`);
});
