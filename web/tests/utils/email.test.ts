import { describe, expect, it } from "vitest";
import { isValidEmail } from "@app/utils/email";

describe("isValidEmail", () => {
	it.each([
		["a normal address", "jane.doe@example.com"],
		["a plus tag", "jane+tv@mail.example.co.uk"],
	])("accepts %s", (_what, email) => {
		expect(isValidEmail(email)).toBe(true);
	});

	it.each([
		["an emoji in the local part", "ja😀ne@example.com"],
		["an emoji in the domain", "jane@exa😀mple.com"],
		["a missing @", "jane.example.com"],
		["a missing TLD", "jane@example"],
		["an empty TLD", "jane@example."],
		["a space in the local part", "jane doe@example.com"],
		["a space in the domain", "jane@exa mple.com"],
	])("rejects %s", (_what, email) => {
		expect(isValidEmail(email)).toBe(false);
	});
});
