import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { IconName } from "../src/enums/iconName";
import { ICON_DRAWINGS } from "../src/utils/iconDrawings";

// Tests run from app/.test-build/tests
const ROOT = join(__dirname, "../../..");
const SOURCES = ["app/src", "app/App.tsx", "web/src"];

/** The only files that may draw from an icon library: the YouTube brand mark */
const BRAND_MARKS = ["app/src/components/TrailerCard.tsx", "web/src/components/TrailerCard.tsx"];
const ICON_LIBRARY = /from\s+"(?:@expo\/vector-icons|react-icons|react-native-vector-icons)[^"]*"/;

test("every IconName has a drawing with valid path data", () => {
	const names = Object.values(IconName);
	assert.deepEqual(Object.keys(ICON_DRAWINGS).sort(), [...names].sort());
	for (const name of names) {
		const { outline, filled } = ICON_DRAWINGS[name];
		for (const shapes of filled ? [outline, filled] : [outline]) {
			assert.ok(shapes.length > 0, name);
			for (const shape of shapes) {
				assert.match(shape.d, /^M[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/, name);
				assert.ok(shape.fill || (shape.width ?? 1) > 0, `${name}: a shape that paints nothing`);
			}
			// Components key their paths by d
			assert.equal(new Set(shapes.map((s) => s.d)).size, shapes.length, name);
		}
	}
});

const files = (path: string): string[] =>
	/\.tsx?$/.test(path)
		? [path]
		: readdirSync(path, { withFileTypes: true }).flatMap((entry) =>
				entry.isDirectory() || /\.tsx?$/.test(entry.name) ? files(join(path, entry.name)) : [],
			);

test("no icon library outside the brand marks: icons are Icon + IconName", () => {
	const importing = SOURCES.flatMap((source) => files(join(ROOT, source)))
		.filter((file) => ICON_LIBRARY.test(readFileSync(file, "utf8")))
		.map((file) => relative(ROOT, file).replaceAll("\\", "/"));
	assert.deepEqual(importing.sort(), BRAND_MARKS);
});
