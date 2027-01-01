import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MediaType, WatchStatus } from "@app/enums";
import ShowCard from "../../src/components/ShowCard";
import { renderWithProviders } from "../render";

const item = {
	tmdbId: 1,
	mediaType: MediaType.TV,
	status: WatchStatus.WATCHING,
	nextEpisode: { season: 1, episode: 1 },
	rewatchCount: 0,
	title: "Show",
	posterPath: null,
};

describe("Watch list card by keyboard (web)", () => {
	it("is a tab stop that Enter and Space open; its buttons keep their own keys", () => {
		const onPress = vi.fn();
		const onTitlePress = vi.fn();
		renderWithProviders(
			<ShowCard
				item={item}
				onPress={onPress}
				onTitlePress={onTitlePress}
				onSwipeLeft={async () => {}}
				onCheckmark={async () => {}}
			/>,
		);
		const card = screen
			.getAllByRole("button")
			.find((b) => b.tagName === "DIV" && b.tabIndex === 0)!;
		fireEvent.keyDown(card, { key: "Enter" });
		fireEvent.keyDown(card, { key: " " });
		expect(onPress).toHaveBeenCalledTimes(2);
		fireEvent.keyDown(screen.getByText("SHOW").closest("button")!, {
			key: "Enter",
		});
		fireEvent.keyDown(screen.getByRole("button", { name: "Mark watched" }), { key: "Enter" });
		expect(onPress).toHaveBeenCalledTimes(2);
	});
});
