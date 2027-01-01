import { useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import BottomSheet from "../../src/components/BottomSheet";
import EpisodeDetailModal from "../../src/components/EpisodeDetailModal";
import { renderWithProviders } from "../render";

const episodes = [1, 2, 3].map((episode) => ({
	season: 1,
	episode,
	title: `Ep ${episode}`,
	airDate: "2020-01-01",
	runtime: 40,
	stillPath: null,
	overview: null,
}));
const NONE = new Map<string, number>();
const NEXT = { season: 1, episode: 1 };
const onClose = vi.fn();

/** Opened from a button, on E03: marking it asks about E01 and E02 */
function Opener() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button onClick={() => setOpen(true)}>Open</button>
			<EpisodeDetailModal
				visible={open}
				tmdbId={1}
				showTitle="Show"
				showPosterPath={null}
				showBackdropPath={null}
				episodes={episodes}
				initialIndex={2}
				watchedKeys={NONE}
				currentNextEpisode={NEXT}
				onMarkWatched={async () => {}}
				onMarkWatchedThrough={async () => {}}
				onUnmarkWatched={async () => {}}
				onClose={() => {
					onClose();
					setOpen(false);
				}}
			/>
		</>
	);
}

const popup = () => screen.queryByRole("button", { name: "Just This One" });
const openCarousel = () => {
	renderWithProviders(<Opener />);
	const opener = screen.getByRole("button", { name: "Open" });
	opener.focus();
	fireEvent.click(opener);
	return { opener, dialog: screen.getByRole("dialog", { name: "Show episodes" }) };
};
const markThird = () => {
	const button = screen.getAllByRole("button", { name: "Mark as Watched" })[2];
	button.focus();
	fireEvent.click(button);
};

describe("Episode card keyboard (web)", () => {
	beforeAll(() => {
		Element.prototype.scrollTo = () => {};
	});

	it("the card the scroll ends on is the live one, however fast the scroll events come", () => {
		const width = vi
			.spyOn(Element.prototype, "getBoundingClientRect")
			.mockReturnValue({ width: 100 } as DOMRect);
		const { dialog } = openCarousel();
		const live = () =>
			screen
				.getAllByRole("button", { name: "Mark as Watched", hidden: true })
				.map((button) => !button.closest("[inert]"));
		expect(live()).toEqual([false, false, true]);
		const scroller = [dialog, ...dialog.querySelectorAll("*")].find((el) =>
			el.className.toString().includes("scroller"),
		)!;
		// Opening jumps to the card: an event from before the jump and one after, in one render
		act(() => {
			for (const left of [0, 200]) {
				scroller.scrollLeft = left;
				scroller.dispatchEvent(new Event("scroll"));
			}
		});
		expect(live()).toEqual([false, false, true]);
		width.mockRestore();
	});

	it("Escape with the popup open closes only the popup; arrows do nothing meanwhile", async () => {
		const scroll = vi.spyOn(Element.prototype, "scrollTo");
		onClose.mockClear();
		openCarousel();
		markThird();
		expect(popup()).toBeInTheDocument();
		scroll.mockClear();
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		expect(scroll).not.toHaveBeenCalled();
		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() => expect(popup()).toBeNull());
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(window, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("focus moves in, Tab stays inside, and goes back where it was", async () => {
		const { opener, dialog } = openCarousel();
		await waitFor(() => expect(dialog).toHaveFocus());
		// Side cards are inert
		expect(dialog.querySelectorAll("[inert]")).toHaveLength(2);
		fireEvent.keyDown(window, { key: "Tab" });
		const first = document.activeElement as HTMLElement;
		expect(dialog).toContainElement(first);
		expect(first.closest("[inert]")).toBeNull();
		fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
		const last = document.activeElement as HTMLElement;
		expect(last).not.toBe(first);
		expect(dialog).toContainElement(last);
		fireEvent.keyDown(window, { key: "Tab" });
		expect(first).toHaveFocus();

		// The popup on top takes the trap, then gives the focus back
		markThird();
		const ask = popup()!.closest<HTMLElement>('[role="dialog"]')!;
		await waitFor(() => expect(ask).toHaveFocus());
		fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
		expect(ask).toContainElement(document.activeElement as HTMLElement);
		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() => expect(opener).toHaveFocus());
	});

	it("a sheet over the card has the keys: Escape closes only it, arrows do nothing meanwhile", async () => {
		function WithSheet() {
			const [sheet, setSheet] = useState(false);
			return (
				<>
					<Opener />
					<button onClick={() => setSheet(true)}>Services</button>
					<BottomSheet visible={sheet} label="Where" onClose={() => setSheet(false)} trapFocus>
						<button>One</button>
					</BottomSheet>
				</>
			);
		}
		const scroll = vi.spyOn(Element.prototype, "scrollTo");
		onClose.mockClear();
		renderWithProviders(<WithSheet />);
		fireEvent.click(screen.getByRole("button", { name: "Open" }));
		fireEvent.click(screen.getByRole("button", { name: "Services" }));
		await screen.findByRole("dialog", { name: "Where" });
		scroll.mockClear();
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		expect(scroll).not.toHaveBeenCalled();
		fireEvent.keyDown(window, { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Where" })).toBeNull());
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(window, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
