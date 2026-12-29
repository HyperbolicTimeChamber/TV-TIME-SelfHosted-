import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Tests run from app/.test-build/tests
const COMPONENTS = join(__dirname, "../../src/components");
const RN_IMPORT = /import\s*\{([^}]*)\}\s*from\s*"react-native";/g;

/** React Native's Pressable loses a tap while the drawer under it is still sliding in */
test("buttons in a drawer are gesture-handler's, so the first tap counts", () => {
	const drawers = readdirSync(join(COMPONENTS, "modals"))
		.filter((file) => file.endsWith(".tsx"))
		.map((file) => join(COMPONENTS, "modals", file))
		.filter((file) => /from "\.\/BottomSheet"/.test(readFileSync(file, "utf8")));
	assert.ok(drawers.some((file) => file.endsWith("UpdateSheet.tsx")));
	for (const file of [...drawers, join(COMPONENTS, "SegmentedControl.tsx")]) {
		const names = [...readFileSync(file, "utf8").matchAll(RN_IMPORT)].flatMap((m) =>
			m[1].split(",").map((name) => name.trim()),
		);
		assert.ok(!names.includes("Pressable"), `${file} uses React Native's Pressable`);
	}
});
