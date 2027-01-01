/** Runs before the app's own code: every web request is answered here or refused */
import axios, { AxiosError, type AxiosResponse } from "axios";
import { isHanging, latency, sleep, traced } from "./net";
import { tmdbAnswer } from "./tmdb";

const TMDB = "https://api.themoviedb.org/3";

axios.defaults.adapter = async (config) => {
	const url = `${config.baseURL ?? ""}${config.url ?? ""}`;
	const hanging = isHanging();
	await traced(`web ${url.split("?")[0]}`, () => sleep(latency()));
	if (hanging || !url.startsWith(TMDB)) {
		console.warn(`[fake] refused ${url.split("?")[0]}`);
		throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config);
	}
	const data = tmdbAnswer(url.slice(TMDB.length), config.params);
	const response = { data, status: data ? 200 : 404, statusText: "", headers: {}, config } as AxiosResponse;
	if (data) return response;
	throw new AxiosError("Request failed with status code 404", AxiosError.ERR_BAD_REQUEST, config, null, response);
};

globalThis.fetch = (async (input: unknown) => {
	const url = String((input as { url?: string })?.url ?? input);
	await traced(`web ${url.split("?")[0]}`, () => sleep(latency()));
	// The viewer's country, by their address
	if (url.startsWith("https://api.country.is")) return { ok: true, status: 200, json: async () => ({ country: "DE" }) };
	console.warn(`[fake] refused ${url.split("?")[0]}`);
	throw new TypeError("Network request failed");
}) as unknown as typeof fetch;
