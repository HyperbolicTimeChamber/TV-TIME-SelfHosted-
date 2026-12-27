import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GEAR_OPEN_AFTER_MS } from "@app/enums";
import SettingsGear from "../../../src/screens/ProfileScreen/SettingsGear";

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

it("spins first, then opens Settings once, however often it's tapped", () => {
	const onOpen = vi.fn();
	render(<SettingsGear onOpen={onOpen} />);
	const gear = screen.getByRole("button", { name: "Settings" });
	fireEvent.click(gear);
	fireEvent.click(gear);
	expect(onOpen).not.toHaveBeenCalled();
	act(() => vi.advanceTimersByTime(GEAR_OPEN_AFTER_MS));
	expect(onOpen).toHaveBeenCalledTimes(1);
});
