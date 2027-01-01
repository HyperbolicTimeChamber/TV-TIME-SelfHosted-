import assert from "node:assert/strict";
import { test } from "node:test";
import { UNREACHABLE_TEXT, errorText } from "../src/utils/errorText";

const coded = (code: string, message: string) => Object.assign(new Error(message), { code });
const FALLBACK = "Couldn't save.";

const CASES: [string, unknown, string][] = [
	["server away (native)", coded("firestore/unavailable", "[firestore/unavailable] The service is currently unavailable."), UNREACHABLE_TEXT],
	["server away (web)", coded("unavailable", "Failed to get document because the client is offline."), UNREACHABLE_TEXT],
	["request lost", coded("ERR_NETWORK", "Network Error"), UNREACHABLE_TEXT],
	["refused by the rules", coded("permission-denied", "Missing or insufficient permissions."), FALLBACK],
	["only the prefix tells the code", new Error("[firestore/permission-denied] The caller does not have permission"), FALLBACK],
	["our function's refusal", coded("functions/resource-exhausted", "Too many requests. Try again in a minute."), "Too many requests. Try again in a minute."],
	["our function's refusal (native text)", coded("functions/failed-precondition", "[functions/failed-precondition] Already importing."), "Already importing."],
	["our function couldn't reach TMDB", coded("functions/unavailable", "Could not reach TMDB. Try again later."), "Could not reach TMDB. Try again later."],
	["our functions are away", coded("functions/unavailable", "[functions/unavailable] UNAVAILABLE"), UNREACHABLE_TEXT],
	["a function that took too long", coded("functions/deadline-exceeded", "DEADLINE_EXCEEDED"), UNREACHABLE_TEXT],
	["unreadable JSON", new SyntaxError("Unexpected token < in JSON at position 0"), FALLBACK],
	["a function that broke", coded("functions/internal", "INTERNAL"), FALLBACK],
	["a bug", new TypeError("undefined is not an object"), FALLBACK],
	["our own message", new Error("This file has no shows in it."), "This file has no shows in it."],
	["nothing", undefined, FALLBACK],
	["empty", new Error(""), FALLBACK],
];
for (const [name, error, text] of CASES) test(`errorText: ${name}`, () => assert.equal(errorText(error, FALLBACK), text));
