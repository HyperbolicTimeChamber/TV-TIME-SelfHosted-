import type { UserFacets } from "./titleFacets";
import {
  EpisodeType,
  MediaType,
  NotificationType,
  RefreshReason,
  SearchScope,
  SubjectKind,
  TmdbStudioType,
  WatchStatus,
} from "./enums";

export interface TMDBEpisode {
  episode_number: number;
  name: string;
  overview: string;
  air_date: string | null;
  runtime: number | null;
  still_path: string | null;
  /** TMDB marks finales / mid-season finales explicitly */
  episode_type?: EpisodeType;
}

export interface TMDBSeasonDetail {
  season_number: number;
  episodes: TMDBEpisode[];
  air_date: string | null;
}

export interface TMDBShowDetail {
  id: number;
  name?: string;
  title?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  status: string;
  number_of_seasons?: number;
  number_of_episodes?: number;
  runtime?: number | null;
  episode_run_time?: number[];
  first_air_date?: string;
  release_date?: string;
  vote_average: number;
  genres?: Array<{ id: number; name: string }>;
  seasons?: Array<{
    season_number: number;
    episode_count: number;
    air_date: string | null;
    poster_path?: string | null;
  }>;
  credits?: {
    crew: Array<{ job: string; department: string; name: string }>;
  };
  original_language?: string;
  videos?: { results?: TmdbVideo[] };
  images?: { logos?: TMDBLogo[] };
  /** append_to_response=keywords — TV lists them under results, movies under keywords */
  keywords?: { results?: TMDBKeyword[]; keywords?: TMDBKeyword[] };
  external_ids?: { tvdb_id?: number | null; imdb_id?: string | null };
  /** ISO 3166-1 codes; the first sets the studio timezone of untimed episodes */
  origin_country?: string[];
  /** Studios: TV networks (HBO, Disney+) and production companies — the Studio filter */
  networks?: Array<{ id: number; name: string }>;
  production_companies?: Array<{ id: number; name: string }>;
}

export interface TmdbVideo {
  key: string;
  name: string;
  site: string;
  type: string;
  iso_639_1?: string | null;
  official?: boolean;
  published_at?: string;
}

export interface TMDBKeyword {
  id: number;
  name: string;
}

export interface TMDBLogo {
  file_path: string;
  iso_639_1: string | null;
}

export interface CatalogEpisode {
  episodeNumber: number;
  title: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
  /** TMDB episode_type; absent on docs written before it was stored → treated as not a finale */
  episodeType?: EpisodeType;
  /** episodeType === FINALE (kept for older app builds that read this flag) */
  isSeasonFinale?: boolean;
  /** Exact UTC air time from TVMaze (ISO); clients turn it into their local day.
   *  Absent when TVMaze doesn't know the episode → fall back to airDate (US date) */
  airStamp?: string;
}

export interface CatalogSeason {
  seasonNumber: number;
  episodeCount: number;
  airDate: string | null;
  /** The season's own poster; null when TMDB has none (the show's poster stands in) */
  posterPath?: string | null;
  episodes: CatalogEpisode[];
}

/** A streaming service offering a title (TMDB watch providers, data by JustWatch) */
export interface StoredWatchProvider {
  id: number;
  name: string;
  /** TMDB image path of the service's logo */
  logo: string;
}

/** A title's streaming services in one country — an empty list is stored too (no refetch) */
export interface RegionWatchProviders {
  /** Subscription, free and ad-supported services (not rent / buy), TMDB's order */
  providers: StoredWatchProvider[];
  /** TMDB's watch page for the title there (links on to each service) */
  link: string | null;
  /** ms epoch */
  updatedAt: number;
}

/**
 * Where to Watch on a catalog doc (or a watchProviders/ doc): only countries someone opened the
 * info page from — the weekly sync refreshes just these
 */
export interface WatchProvidersFields {
  watchProviders?: Record<string, RegionWatchProviders>;
  /** The countries in watchProviders (queryable: the weekly sync finds titles by it) */
  watchRegions?: string[];
}

/** One cast member (TMDB credits: movies / aggregate_credits: shows) */
export interface StoredCastMember {
  id: number;
  name: string;
  /** Their part (a show's most-played one) */
  character: string | null;
  /** TMDB image path of their photo */
  profile: string | null;
  /** Shows: episodes they're in */
  episodes?: number;
  /** IMDb id ("nm0000093"), null when TMDB has none; absent until first looked up (subjectLink) */
  imdbId?: string | null;
}

/** A studio (TV network / production company) with a logo — the info page Studios row */
export interface StoredStudio {
  id: number;
  name: string;
  /** TMDB image path of its logo */
  logo: string;
  /** Which of TMDB's two lists it's in; absent until first looked up (subjectLink) */
  studioType?: TmdbStudioType;
  /** Its own website, null when TMDB has none */
  homepage?: string | null;
}

/** A movie's director with their photo (info page credits) */
export interface StoredCrewMember {
  id: number;
  name: string;
  profile: string | null;
  /** As StoredCastMember's */
  imdbId?: string | null;
}

export interface SubjectLinkRequest {
  tmdbId: number;
  mediaType: MediaType;
  kind: SubjectKind;
  id: number;
}

/** What the subjectLink callable answers: a person's imdbId, or a studio's type + homepage */
export interface SubjectLink {
  imdbId?: string | null;
  studioType?: TmdbStudioType;
  homepage?: string | null;
}

/** A YouTube trailer: `key` is the video's id */
export interface StoredTrailer {
  key: string;
  name: string;
}

/** Trailers on a catalog doc (or a titleExtras/ doc): best first, empty = TMDB had none then */
export interface TrailerFields {
  trailers?: StoredTrailer[];
  /** ms epoch */
  trailersCheckedAt?: number;
}

/**
 * Info page extras on a catalog doc (or a titleExtras/ doc), with WatchProvidersFields. Empty
 * lists are stored too, so nothing is asked of TMDB twice
 */
export interface TitleExtrasFields extends WatchProvidersFields, TrailerFields {
  /** Featured: a movie's leads / a show's regulars */
  cast?: StoredCastMember[];
  /** Everyone in the full cast (titleCredits/) */
  castTotal?: number;
  /** Movies: release date per country ("YYYY-MM-DD"), null when TMDB has none for it */
  localReleases?: Record<string, string | null>;
  /** Movies' directors (empty for shows) */
  directors?: StoredCrewMember[];
  /** Movies' writers — screenplay, story, novel (empty for shows) */
  writers?: StoredCrewMember[];
  /** With logos (the info page row) — not `studios`, which holds the names the Studio filter uses */
  studioLogos?: StoredStudio[];
  /** ms epoch */
  creditsUpdatedAt?: number;
}

/** What the titleExtras callable answers */
export interface TitleExtras {
  cast: StoredCastMember[];
  castTotal: number;
  /** A movie's release date in the viewer's country ("YYYY-MM-DD") */
  localRelease: string | null;
  directors: StoredCrewMember[];
  writers: StoredCrewMember[];
  studios: StoredStudio[];
  providers: RegionWatchProviders;
  trailers: StoredTrailer[];
  trailersCheckedAt: number;
}

export interface TitleExtrasRequest {
  tmdbId: number;
  mediaType: MediaType;
  /** The viewer's country (its Where to Watch) */
  region: string;
}

export interface TitleCastPageRequest {
  tmdbId: number;
  mediaType: MediaType;
  /** 0-based */
  page: number;
  /** Only cast members whose name or character contains this (case / accent-insensitive) */
  query?: string;
}

export interface TitleCastPage {
  members: StoredCastMember[];
  total: number;
  hasMore: boolean;
}

export interface WatchProvidersRequest {
  tmdbId: number;
  mediaType: MediaType;
  region: string;
}

export interface CatalogShow extends TrailerFields {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  overview: string;
  status: string;
  totalSeasons: number;
  totalEpisodes: number;
  runtime: number | null;
  voteAverage: number;
  firstAirDate: string | null;
  releaseDate: string | null;
  seasons: CatalogSeason[];
  genres: string[];
  /** TMDB keyword names (lowercase), at most TITLE_KEYWORD_MAX — Watch History filters on them */
  keywords?: string[];
  /** TMDB origin_country codes ("KR") — the Watch History Country filter */
  countries?: string[];
  /** TMDB networks (TV) + production companies, by name — the Watch History Studio filter */
  studios?: string[];
  /** TMDB title logo (English, else language-neutral); null = TMDB has none */
  logoPath?: string | null;
  /** TVMaze show id (cached so later syncs skip the lookup); null = not on TVMaze */
  tvmazeId?: number | null;
  credits?: {
    directors: string[];
    writers: string[];
    producers: string[];
  };
  /** Last refreshShow TMDB check (epoch ms) — dedupes refreshes across users */
  lastTmdbCheckAt?: number;
  /** refreshShow wrote this doc since the last syncCatalog → sync lists it as changed */
  refreshedSinceSync?: boolean;
  /** Dates (UTC, YYYY-MM-DD) in the next 14 days an episode airs / the movie releases — notifyAirings queries it */
  airDates14?: string[];
}

// Import types
export interface ImportEpisode {
  season: number;
  episode: number;
  watchedAt: string;
  /** Restoring a Watchloom export: how many times it was watched (default 1) */
  watchCount?: number;
}

export interface ImportMatch {
  tmdbId: number;
  mediaType: MediaType;
  status: WatchStatus;
  watchedEpisodes?: ImportEpisode[];
  movieRuntime?: number;
  movieWatchedAt?: string;
  /** Restoring a Watchloom export only (all optional — a TV Time import sends none) */
  movieWatchCount?: number;
  rewatchCount?: number;
  /** Explicit next episode (null = nothing left) instead of deriving it from the latest watched */
  nextEpisode?: { season: number; episode: number } | null;
}

export interface ImportRequest {
  matches: ImportMatch[];
  /** Settings → Import: titles already tracked are skipped entirely (nothing overwritten) */
  keepExisting?: boolean;
  /** Settings → Import: cancelAccountJob by this id stops it and takes back what it added */
  jobId?: string;
}

export interface ImportStats {
  showsImported: number;
  moviesImported: number;
  episodesImported: number;
  minutesImported: number;
  /** keepExisting: titles left alone because they were already tracked */
  titlesSkipped?: number;
  /** The user's filter choices as rebuilt by the import (tv / movie) — the client keeps them */
  facets?: Record<MediaType, UserFacets>;
}

// removeShow types
export interface RemoveShowRequest {
  tmdbId: number;
  mediaType: MediaType;
}

// markSeasonWatched types
export interface EpisodeInput {
  episodeNumber: number;
  name: string;
  runtime: number;
}

export interface MarkSeasonRequest {
  tmdbId: number;
  seasonNumber: number;
  episodes: EpisodeInput[];
  nextEpisode: { season: number; episode: number } | null;
  nextEpisodeName: string | null;
  nextEpisodeAirDate: string | null;
  isShowComplete: boolean;
  /** Leave tracking doc untouched (mark doesn't continue the watch run) */
  skipTracking?: boolean;
  status?: WatchStatus;
  incrementRewatch?: boolean;
  /** Absolute rewatch run number to store (wins over incrementRewatch) */
  rewatchCount?: number;
  /** How long before now this batch's last episode should count as finished — set when one
   *  catch-up spans several calls (seasons / chunks), so they lay end to end, not on top of
   *  each other. 0 / missing = now */
  endOffsetMs?: number;
  /** Episodes PACKED_MARK_GAP_MS apart instead of a runtime apart (Speedster backfill) */
  packed?: boolean;
}

// refreshShow types
export interface RefreshShowRequest {
  tmdbId: number;
  mediaType: MediaType;
  reason: RefreshReason;
  /** Seasons the client knows are stale (e.g. its next episode's season) */
  seasons?: number[];
}

export interface RefreshShowResponse {
  /** True when this call fetched TMDB and wrote the doc */
  refreshed: boolean;
  /** Current catalog doc (without trackedBy); null when no doc exists */
  catalog: Omit<CatalogShow, "trackedBy"> | null;
}

// searchTitles types
export interface SearchTitlesRequest {
  query: string;
  scope: SearchScope;
  /** 1-based; batch n covers TMDB pages (n-1)*SEARCH_PAGES_PER_BATCH+1 … n*SEARCH_PAGES_PER_BATCH */
  batch: number;
}

/** A TMDB search result as TMDB sends it, media_type always set */
export type SearchTitle = Record<string, unknown> & {
  id: number;
  media_type: MediaType;
};

export interface SearchTitlesResponse {
  /** This batch's TV shows + movies in TMDB relevance order, deduped, no people */
  results: SearchTitle[];
  batch: number;
  totalBatches: number;
  totalResults: number;
}

/** One episode in an airing push */
export interface AiringPushItem {
  season: number;
  episode: number;
  name: string;
  airDate: string | null;
  /** Exact UTC air time (TVMaze); absent → only the date is known */
  airStamp?: string;
}

/** FCM data of the airing push — every value is a string (the app's AiringPush parses it) */
export interface AiringPushData {
  type: NotificationType;
  docId: string;
  mediaType: MediaType;
  title: string;
  /** JSON of AiringPushItem[] (at most AIRING_PUSH_MAX_ITEMS) */
  items: string;
  /** Real number of episodes airing, even when `items` was cut */
  count: string;
  /** Movies: the release date */
  releaseDate?: string;
}
