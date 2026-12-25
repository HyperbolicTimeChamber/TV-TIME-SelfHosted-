import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { MediaType, QueryKey } from "@app/enums";

const TRAILER = { key: "abcdefghijk", name: "Official Trailer" };
const answer = vi.fn();
vi.mock("@app/services/titleExtras", () => ({ fetchTitleExtras: (...a: unknown[]) => answer(...a) }));
vi.mock("@app/hooks/useWatchProviders", () => ({ useUserRegion: () => ({ data: "DE" }) }));

import { useTitleExtras } from "@app/hooks/useTitleExtras";

const full = {
	cast: [], castTotal: 0, directors: [], writers: [], studioLogos: [],
	localReleases: { DE: null }, watchProviders: { DE: { providers: [], link: null, updatedAt: 1 } },
};
const run = (catalog?: object) => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	if (catalog) client.setQueryData([QueryKey.SHOW, 5, MediaType.MOVIE], { catalog });
	const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
	return renderHook(() => useTitleExtras(5, MediaType.MOVIE), { wrapper }).result;
};

beforeEach(() => {
	answer.mockReset().mockResolvedValue({ ...full, studios: [], trailers: [TRAILER], trailersCheckedAt: Date.now() });
});

it("a title stored with its trailer asks nothing", async () => {
	const r = run({ ...full, trailers: [TRAILER] });
	await new Promise((ok) => setTimeout(ok, 20));
	expect(answer).not.toHaveBeenCalled();
	expect(r.current.trailers).toEqual([TRAILER]);
	expect(r.current.trailersPending).toBe(false);
});

it("a stored none isn't asked again soon", async () => {
	run({ ...full, trailers: [], trailersCheckedAt: Date.now() });
	await new Promise((ok) => setTimeout(ok, 20));
	expect(answer).not.toHaveBeenCalled();
});

it("stored before trailers were: one call, and the rest of the page doesn't wait for it", async () => {
	const r = run(full);
	expect(r.current.isPending).toBe(false);
	expect(r.current.data?.providers).toBeDefined();
	expect(r.current.trailersPending).toBe(true);
	await waitFor(() => expect(r.current.trailers).toEqual([TRAILER]));
	expect(answer).toHaveBeenCalledTimes(1);
	expect(r.current.trailersPending).toBe(false);
});

it("the lookup failing (or a server without trailers) only means no trailer", async () => {
	answer.mockRejectedValue(new Error("down"));
	const r = run(full);
	await waitFor(() => expect(r.current.trailersPending).toBe(false));
	expect(r.current.trailers).toBeUndefined();
	expect(r.current.isError).toBe(false);
});
