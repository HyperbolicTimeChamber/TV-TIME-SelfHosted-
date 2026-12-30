/**
 * Guest (logged-out web) TMDB access. Only read endpoints the search + show
 * info screens need are allowed; everything else is rejected so the proxy
 * can't be used as an open TMDB relay.
 */

type Params = Record<string, (v: string) => boolean>;

interface Route {
  pattern: RegExp;
  /** CDN cache lifetime (seconds) — Firebase Hosting caches by full URL */
  sMaxAge: number;
  /** A route with its own params takes exactly these, all of them, and no others */
  params?: Params;
}

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const is = (fixed: string) => (v: string) => v === fixed;
const DISCOVER_FIXED: Params = {
  sort_by: is("popularity.desc"),
  include_adult: is("false"),
};

const ROUTES: Route[] = [
  // Search → Upcoming (app/src/services/tmdb.ts discoverUpcoming)
  {
    pattern: /^\/discover\/movie$/,
    sMaxAge: 6 * HOUR,
    params: {
      ...DISCOVER_FIXED,
      region: (v) => /^[A-Z]{2}$/.test(v),
      "release_date.gte": isDate,
      "release_date.lte": isDate,
      with_release_type: is("2|3"),
    },
  },
  {
    pattern: /^\/discover\/tv$/,
    sMaxAge: 6 * HOUR,
    params: {
      ...DISCOVER_FIXED,
      "first_air_date.gte": isDate,
      "first_air_date.lte": isDate,
    },
  },
  { pattern: /^\/search\/(multi|tv|movie)$/, sMaxAge: HOUR },
  { pattern: /^\/trending\/(all|tv|movie)\/(day|week)$/, sMaxAge: 6 * HOUR },
  { pattern: /^\/(tv|movie)\/\d+$/, sMaxAge: DAY },
  { pattern: /^\/tv\/\d+\/season\/\d+$/, sMaxAge: DAY },
  // Info page Where to Watch: country names for its title (the services come from the
  // watchProviders callable)
  { pattern: /^\/configuration\/countries$/, sMaxAge: 7 * DAY },
];

const ALLOWED_PARAMS: Params = {
  query: (v) => v.length > 0 && v.length <= 100,
  page: (v) => /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) <= 500,
  append_to_response: (v) =>
    v.split(",").every((p) => ["credits", "similar", "images"].includes(p)),
  // Title logos with the details (images): English + language-neutral only
  include_image_language: (v) => v === "en,null",
  language: (v) => /^[a-z]{2}(-[A-Z]{2})?$/.test(v),
};

export const PROXY_PREFIX = "/api/tmdb";

export type ProxyResolution =
  | {
      ok: true;
      tmdbPath: string;
      params: Record<string, string>;
      sMaxAge: number;
    }
  | { ok: false; status: number; error: string };

export function resolveProxyRequest(
  method: string,
  rawPath: string,
  query: Record<string, unknown>,
): ProxyResolution {
  if (method !== "GET")
    return { ok: false, status: 405, error: "Method not allowed" };

  const tmdbPath = rawPath.startsWith(PROXY_PREFIX)
    ? rawPath.slice(PROXY_PREFIX.length)
    : rawPath;
  const route = ROUTES.find((r) => r.pattern.test(tmdbPath));
  if (!route) return { ok: false, status: 404, error: "Unsupported endpoint" };

  const params: Record<string, string> = {};
  const allowed = route.params ?? ALLOWED_PARAMS;
  for (const [key, value] of Object.entries(query)) {
    const valid = Object.hasOwn(allowed, key) ? allowed[key] : undefined;
    // Reject unknown / repeated params (incl. any api_key) rather than drop them: the CDN caches
    // by full URL, so `?x=<random>` would otherwise miss the cache and reach TMDB every time
    if (!valid) return { ok: false, status: 400, error: `Unsupported param ${key}` };
    if (typeof value !== "string" || !valid(value))
      return { ok: false, status: 400, error: `Invalid ${key}` };
    params[key] = value;
  }
  const missing = Object.keys(route.params ?? {}).find((key) => !(key in params));
  if (missing) return { ok: false, status: 400, error: `${missing} required` };
  if (tmdbPath.startsWith("/search/") && !params.query) {
    return { ok: false, status: 400, error: "query required" };
  }
  return { ok: true, tmdbPath, params, sMaxAge: route.sMaxAge };
}
