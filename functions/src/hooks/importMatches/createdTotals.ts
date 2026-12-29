import type { DocWrite } from "../batchWrites";

/**
 * What the history docs an import created add up to: how many docs (`episodes` / `movies`, what
 * the user is told), and the watches and minutes the user's stats grow by — a restored rewatch
 * counts each time, as it does when marked in the app
 */
export function createdTotals(created: DocWrite[]) {
  const totals = { episodes: 0, movies: 0, episodesImported: 0, moviesImported: 0, minutesImported: 0 };
  for (const { ref, data } of created) {
    const plays: number = data.watchCount ?? 1;
    if (ref.parent.id === "watchedMovies") {
      totals.movies++;
      totals.moviesImported += plays;
    } else {
      totals.episodes++;
      totals.episodesImported += plays;
    }
    totals.minutesImported += (data.runtime ?? 0) * plays;
  }
  return totals;
}
