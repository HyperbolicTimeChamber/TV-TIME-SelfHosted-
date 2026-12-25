import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CATALOG_HEAD_START_MS, MediaType, TMDB_PROXY_KEY } from "@app/enums";

const tmdb = vi.fn();
const catalog = vi.fn();
vi.mock("@app/services", async (original) => ({
	...(await original<typeof import("@app/services")>()),
	getShowDetails: (...a: unknown[]) => tmdb(...a),
	getCatalogShow: (...a: unknown[]) => catalog(...a),
}));

import { useShowDetails } from "@app/hooks/useShowDetails";
import { loadAppConfig } from "../../src/store/authSlice";
import { store } from "../../src/store";

const stored = { tmdbId: 3, mediaType: "movie", title: "Stored", seasons: [], genres: [], credits: { directors: [], writers: [], producers: [] } };
const run = () => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	return renderHook(() => useShowDetails(3, MediaType.MOVIE), { wrapper }).result;
};
const key = (appTmdbApiKey: string) => store.dispatch({ type: loadAppConfig.fulfilled.type, payload: { appTmdbApiKey } });
const later = <T,>(value: T, ms: number) => new Promise<T>((ok) => setTimeout(() => ok(value), ms));

beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	key("key");
	tmdb.mockReset().mockResolvedValue({ id: 3, title: "From TMDB" });
	catalog.mockReset();
});
afterEach(() => vi.useRealTimers());

it("a stored title never asks TMDB", async () => {
	catalog.mockResolvedValue(stored);
	const r = run();
	await waitFor(() => expect(r.current.data?.title).toBe("Stored"));
	await act(() => vi.advanceTimersByTimeAsync(CATALOG_HEAD_START_MS * 3));
	expect(tmdb).not.toHaveBeenCalled();
});

it("one that isn't stored, or a failed read, comes from TMDB in one call", async () => {
	catalog.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("offline"));
	for (let n = 1; n <= 2; n++) {
		const r = run();
		await waitFor(() => expect(r.current.data?.title).toBe("From TMDB"));
		expect(tmdb).toHaveBeenCalledTimes(n);
	}
});

it("a slow database doesn't hold TMDB up, and it's still one call", async () => {
	catalog.mockImplementation(() => later(null, CATALOG_HEAD_START_MS * 3));
	const r = run();
	await act(() => vi.advanceTimersByTimeAsync(CATALOG_HEAD_START_MS - 50));
	expect(tmdb).not.toHaveBeenCalled();
	await act(() => vi.advanceTimersByTimeAsync(100));
	expect(tmdb).toHaveBeenCalledTimes(1);
	await act(() => vi.advanceTimersByTimeAsync(CATALOG_HEAD_START_MS * 3));
	await waitFor(() => expect(r.current.data?.title).toBe("From TMDB"));
	expect(tmdb).toHaveBeenCalledTimes(1);
});

it("a guest goes straight to TMDB", async () => {
	key(TMDB_PROXY_KEY);
	const r = run();
	await waitFor(() => expect(r.current.data?.title).toBe("From TMDB"));
	expect(catalog).not.toHaveBeenCalled();
});
