import AsyncStorage from "@react-native-async-storage/async-storage";
import {
	CacheKey,
	COUNTRY_LOOKUP_TIMEOUT_MS,
	COUNTRY_LOOKUP_URL,
	USER_REGION_TTL_MS,
	type MediaType,
} from "../enums";

const ISO_COUNTRY = /^[A-Z]{2}$/;

/** The device locale's region ("en-GB" → "GB"); US when the locale names none */
export function localeRegion(): string {
	try {
		const locale = Intl.DateTimeFormat().resolvedOptions().locale;
		const region = locale.split(/[-_]/).find((p, i) => i > 0 && ISO_COUNTRY.test(p));
		if (region) return region;
	} catch {
		// Fall through
	}
	return "US";
}

async function lookupCountry(): Promise<string | null> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), COUNTRY_LOOKUP_TIMEOUT_MS);
	try {
		const res = await fetch(COUNTRY_LOOKUP_URL, { signal: controller.signal });
		if (!res.ok) return null;
		const country = (await res.json())?.country;
		return typeof country === "string" && ISO_COUNTRY.test(country) ? country : null;
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

/** The country looked up within the last day (or `maxAge`); null when there's none (no lookup) */
async function savedRegion(maxAge = USER_REGION_TTL_MS): Promise<string | null> {
	try {
		const saved = await AsyncStorage.getItem(CacheKey.USER_REGION);
		if (saved) {
			const { region, at } = JSON.parse(saved);
			if (ISO_COUNTRY.test(region) && Date.now() - at < maxAge) return region;
		}
	} catch {
		// As good as none
	}
	return null;
}

/** What addShow is sent: with the viewer's country (when known without a lookup) it brings the info page's extras
 *  along in the same TMDB request */
export async function addShowRequest(tmdbId: number, mediaType: MediaType) {
	const region = await savedRegion();
	return { tmdbId, mediaType, ...(region ? { region } : {}) };
}

/**
 * The viewer's country (ISO 3166-1, e.g. "IN"): from their IP — no permission prompt — kept a
 * day. When the lookup fails (offline, blocked): the last one found, else the device locale's region
 */
export async function getUserRegion(): Promise<string> {
	const saved = await savedRegion();
	if (saved) return saved;
	const looked = await lookupCountry();
	if (!looked) return (await savedRegion(Infinity)) ?? localeRegion();
	AsyncStorage.setItem(CacheKey.USER_REGION, JSON.stringify({ region: looked, at: Date.now() })).catch(
		() => {},
	);
	return looked;
}

/** "IN" → "India" from the runtime's region names; null where it has none (Hermes) */
export function intlCountryName(region: string): string | null {
	try {
		const name = new Intl.DisplayNames(["en"], { type: "region" }).of(region);
		return name && name !== region ? name : null;
	} catch {
		return null;
	}
}
