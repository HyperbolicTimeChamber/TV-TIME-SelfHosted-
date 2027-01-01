import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MediaType, PhotoSubjectKind, SUBJECT_LINK_WAIT_MS } from "@app/enums";
import { renderWithProviders } from "../render";

let answer: (value: { imdbId: string }) => void;
const ask = vi.fn();
vi.mock("@app/services/titleExtras", () => ({ fetchSubjectLink: () => ask() }));

import PhotoTrigger from "../../src/components/PhotoViewer";

const person = { kind: PhotoSubjectKind.PERSON, id: 5, name: "Ada Moss", path: "/a.jpg", tmdbId: 7, mediaType: MediaType.TV };
const tab = { opener: {}, closed: false, location: { href: "" }, close: vi.fn() };

const openViewer = () => {
	const view = renderWithProviders(
		<PhotoTrigger subject={person} radius={8} thumbWidth={100}>
			photo
		</PhotoTrigger>,
	);
	fireEvent.click(screen.getByRole("button", { name: "View Ada Moss" }));
	return view;
};
const link = () => screen.getByRole("link", { name: /Ada Moss/ });

describe("photo popup link", () => {
	beforeEach(() => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		Object.assign(tab, { closed: false, location: { href: "" } });
		tab.close.mockClear();
		ask.mockReset().mockImplementation(() => new Promise((resolve) => (answer = resolve)));
		vi.spyOn(window, "open").mockReturnValue(tab as never);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("a click while the page is still looked up opens it once it's known, once", async () => {
		openViewer();
		fireEvent.click(link());
		fireEvent.click(link());
		expect(window.open).toHaveBeenCalledTimes(1);
		expect(tab.location.href).toBe("");
		await act(async () => {
			answer({ imdbId: "nm123" });
			await vi.advanceTimersByTimeAsync(10);
		});
		expect(tab.location.href).toBe("https://www.imdb.com/name/nm123/");
		expect(ask).toHaveBeenCalledTimes(1);
	});

	it("no answer: the IMDb search instead of waiting on", async () => {
		openViewer();
		fireEvent.click(link());
		await act(() => vi.advanceTimersByTimeAsync(SUBJECT_LINK_WAIT_MS + 10));
		expect(tab.location.href).toContain("imdb.com/find/?q=Ada%20Moss");
	});

	it("closed while waiting: nothing opens", async () => {
		const view = openViewer();
		fireEvent.click(link());
		view.unmount();
		expect(tab.close).toHaveBeenCalled();
	});
});
