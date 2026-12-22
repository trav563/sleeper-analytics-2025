/**
 * A commissioner can override a team's weekly score; Sleeper reports that in
 * `custom_points` and leaves it null otherwise. Everything downstream reads
 * `points`, so the override is applied once, where matchups are fetched.
 */
export const withScoreOverrides = matchups => Array.isArray(matchups)
    ? matchups.map(m => (Number.isFinite(m?.custom_points) ? { ...m, points: m.custom_points } : m))
    : matchups;
