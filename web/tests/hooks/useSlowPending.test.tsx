import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSlowPending } from "@app/hooks/useSlowPending";
import { SLOW_LOAD_MS } from "@app/enums";

const THRESHOLD = 40;
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const hook = () =>
	renderHook(({ pending }) => useSlowPending(pending, THRESHOLD), { initialProps: { pending: true } });

describe("useSlowPending", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it("is false at first, true once pending outlasts the threshold", () => {
		const { result } = hook();
		pass(THRESHOLD - 1);
		expect(result.current).toBe(false);
		pass(1);
		expect(result.current).toBe(true);
	});

	it("never goes true when pending clears before the threshold", () => {
		const { result, rerender } = hook();
		pass(THRESHOLD - 1);
		rerender({ pending: false });
		pass(THRESHOLD * 3);
		expect(result.current).toBe(false);
	});

	it("drops to false the moment the data lands", () => {
		const { result, rerender } = hook();
		pass(THRESHOLD);
		expect(result.current).toBe(true);
		rerender({ pending: false });
		expect(result.current).toBe(false);
	});

	it("the default threshold is 6 seconds", () => {
		expect(SLOW_LOAD_MS).toBe(6000);
	});
});
