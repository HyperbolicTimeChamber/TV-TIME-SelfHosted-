import { act, fireEvent, screen } from "@testing-library/react";
import NoInternetModal from "../../src/components/NoInternetModal";
import { setNoInternetVisible } from "../../src/store/uiSlice";
import { renderWithProviders } from "../render";

it("opens when an action needs a connection and closes on OK", async () => {
	const { store } = renderWithProviders(<NoInternetModal />);
	expect(screen.queryByText("No Internet Connection")).toBeNull();
	act(() => void store.dispatch(setNoInternetVisible(true)));
	expect(await screen.findByText("No Internet Connection")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "OK" }));
	expect(store.getState().ui.noInternetVisible).toBe(false);
});
