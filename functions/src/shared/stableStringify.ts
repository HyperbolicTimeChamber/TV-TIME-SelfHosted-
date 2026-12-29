/** JSON with sorted keys — Firestore doesn't preserve map key order */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

const isObject = (v: unknown): v is object => v !== null && typeof v === "object";

/** An element as stableStringify's join writes it: nothing for a hole or a function */
const element = (list: unknown[], i: number) => (i in list ? (stableStringify(list[i]) ?? "") : "");

function sameList(a: unknown[], b: unknown[]): boolean {
  // Only [] and a lone hole / function still read alike
  if (a.length !== b.length) return a.length + b.length === 1 && stableStringify(a) === stableStringify(b);
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x === y && x !== undefined) continue;
    if (isObject(x) && isObject(y) ? !sameData(x, y) : element(a, i) !== element(b, i)) return false;
  }
  return true;
}

function sameMap(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = Object.keys(b);
  let unmatched = 0;
  for (const k of keys) if (b[k] !== undefined) unmatched++;
  let i = 0;
  for (const k of Object.keys(a)) {
    const x = a[k];
    // Usually both list their keys in the same order; look the key up only when not
    const listed = keys[i++] === k || Object.prototype.propertyIsEnumerable.call(b, k);
    if (x === undefined) continue;
    if (!listed || b[k] === undefined || !sameData(x, b[k])) return false;
    unmatched--;
  }
  return unmatched === 0;
}

/**
 * Same content, whatever order the map keys are in (missing = null): stableStringify(a) ===
 * stableStringify(b), without building the two strings
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isObject(a) && isObject(b)) {
    if (Array.isArray(a)) return Array.isArray(b) && sameList(a, b);
    return !Array.isArray(b) && sameMap(a as Record<string, unknown>, b as Record<string, unknown>);
  }
  return stableStringify(a) === stableStringify(b);
}
