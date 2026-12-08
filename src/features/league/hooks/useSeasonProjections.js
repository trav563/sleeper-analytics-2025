import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchSeasonProjections } from '../../../utils/sleeper';
import { projectedPointsOrNull } from '../../../utils/scoring';

// The projections report gp 18, but a team plays 17. Dividing by 17 was the
// better-calibrated of the two against this league's measured healthy averages
// (bias +0.7 points a game against +1.3), which makes sense: the projection is
// a whole season's points, and a whole season is 17 games.
const GAMES_IN_SEASON = 17;

/**
 * What each player was projected to average per game before the season,
 * scored with this league's own settings.
 *
 * Used as the prior behind every injury baseline: a player hurt in week 2 has
 * barely any healthy games to average, and this is the only estimate of his
 * worth that the injury cannot have contaminated. Returns null on failure,
 * which leaves the baselines resting on observed games alone.
 */
export function useSeasonProjections(season, scoringSettings, enabled = true) {
    const { data, isLoading, error } = useQuery({
        queryKey: ['seasonProjections', String(season)],
        queryFn: () => fetchSeasonProjections(season),
        enabled: enabled && !!season,
        staleTime: 24 * 60 * 60 * 1000, // Preseason numbers never change.
        gcTime: 24 * 60 * 60 * 1000,
        retry: 1,
    });

    const projectedPpg = useMemo(() => {
        if (!data) return null;
        const out = {};
        for (const [pid, stats] of Object.entries(data)) {
            const points = projectedPointsOrNull(stats, scoringSettings);
            if (Number.isFinite(points) && points > 0) out[pid] = points / GAMES_IN_SEASON;
        }
        return Object.keys(out).length ? out : null;
    }, [data, scoringSettings]);

    return { projectedPpg, loading: isLoading, unavailable: !!error };
}
