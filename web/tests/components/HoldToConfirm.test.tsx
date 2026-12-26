import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOLD_TO_CONFIRM_MS } from "@app/enums";
import HoldToConfirm from "../../src/components/HoldToConfirm";

const confirm = vi.fn();
const button = () => screen.getByRole("button", { name: "Hold to Delete" });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("HoldToConfirm", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		confirm.mockClear();
	});
	afterEach(() => vi.useRealTimers());

	it("runs once, only after the full hold", () => {
		render(<HoldToConfirm label="Hold to Delete" onConfirm={confirm} />);
		fireEvent.pointerDown(button(), { button: 0 });
		wait(HOLD_TO_CONFIRM_MS - 1);
		expect(confirm).not.toHaveBeenCalled();
		wait(1);
		wait(HOLD_TO_CONFIRM_MS * 2);
		expect(confirm).toHaveBeenCalledTimes(1);
	});

	it("a tap, a click, an early release, sliding off or a lost popup does nothing", () => {
		const { unmount } = render(<HoldToConfirm label="Hold to Delete" onConfirm={confirm} />);
		fireEvent.click(button());
		for (const end of [fireEvent.pointerUp, fireEvent.pointerLeave, fireEvent.pointerCancel]) {
			fireEvent.pointerDown(button(), { button: 0 });
			wait(HOLD_TO_CONFIRM_MS - 100);
			end(button());
			wait(HOLD_TO_CONFIRM_MS);
		}
		fireEvent.pointerDown(button(), { button: 0 });
		unmount();
		wait(HOLD_TO_CONFIRM_MS);
		expect(confirm).not.toHaveBeenCalled();
	});

	it("Enter has to be held too; nothing runs while it's loading", () => {
		const { rerender } = render(<HoldToConfirm label="Hold to Delete" onConfirm={confirm} />);
		fireEvent.keyDown(button(), { key: "Enter" });
		fireEvent.keyUp(button(), { key: "Enter" });
		wait(HOLD_TO_CONFIRM_MS);
		expect(confirm).not.toHaveBeenCalled();
		fireEvent.keyDown(button(), { key: "Enter" });
		fireEvent.keyDown(button(), { key: "Enter", repeat: true });
		wait(HOLD_TO_CONFIRM_MS);
		expect(confirm).toHaveBeenCalledTimes(1);
		rerender(<HoldToConfirm label="Hold to Delete" onConfirm={confirm} loading />);
		fireEvent.pointerDown(button(), { button: 0 });
		wait(HOLD_TO_CONFIRM_MS);
		expect(confirm).toHaveBeenCalledTimes(1);
	});
});
