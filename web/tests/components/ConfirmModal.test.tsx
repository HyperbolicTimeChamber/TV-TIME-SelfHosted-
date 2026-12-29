import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConfirmModal from "../../src/components/ConfirmModal";

const names = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
const row = (name: string) => screen.getByRole("button", { name }).parentElement;

describe("ConfirmModal popup", () => {
	const base = { visible: true, title: "Sure?", onConfirm: vi.fn(), onClose: vi.fn() };

	it("two answers share the bottom row; the choice above keeps its own", () => {
		const onLead = vi.fn();
		render(
			<ConfirmModal {...base} confirmLabel="Delete" holdLabel="Hold to Delete" leadLabel="Export First" onLead={onLead} />,
		);
		expect(names()).toEqual(["Export First", "Hold to Delete", "Cancel"]);
		expect(row("Hold to Delete")).toBe(row("Cancel"));
		expect(row("Hold to Delete")?.className).toMatch(/actionsBeside/);
		fireEvent.click(screen.getByRole("button", { name: "Hold to Delete" }));
		expect(base.onConfirm).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Export First" }));
		expect(onLead).toHaveBeenCalled();
	});

	it("more answers, or a long one, go under each other", () => {
		const { rerender } = render(
			<ConfirmModal {...base} confirmLabel="For a week" secondaryLabel="For a month" onSecondary={vi.fn()} />,
		);
		expect(names()).toEqual(["For a week", "For a month", "Cancel"]);
		expect(row("Cancel")?.className).not.toMatch(/actionsBeside/);
		rerender(<ConfirmModal {...base} confirmLabel="Mark Previous Too, Please" />);
		expect(row("Cancel")?.className).not.toMatch(/actionsBeside/);
	});
});
