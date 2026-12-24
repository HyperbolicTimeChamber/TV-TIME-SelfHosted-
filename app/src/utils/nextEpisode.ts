/** Find the episode after a given one in catalog */
export function findNextEpisodeInCatalog(
	catalog: any,
	season: number,
	episode: number,
): {
	season: number;
	episode: number;
	title: string | null;
	airDate: string | null;
	runtime: number;
} | null {
	const catalogSeason = catalog?.seasons?.find((s: any) => s.seasonNumber === season);
	const nextInSeason = catalogSeason?.episodes?.find((e: any) => e.episodeNumber === episode + 1);
	if (nextInSeason) {
		return {
			season,
			episode: nextInSeason.episodeNumber,
			title: nextInSeason.title || null,
			airDate: nextInSeason.airDate || null,
			runtime: nextInSeason.runtime || 0,
		};
	}
	const nextCatalogSeason = catalog?.seasons?.find((s: any) => s.seasonNumber === season + 1);
	if (nextCatalogSeason?.episodes?.length > 0) {
		const ep = nextCatalogSeason.episodes[0];
		return {
			season: season + 1,
			episode: ep.episodeNumber ?? 1,
			title: ep.title || null,
			airDate: ep.airDate || null,
			runtime: ep.runtime || 0,
		};
	}
	return null;
}
