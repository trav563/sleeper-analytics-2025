import { useQuery } from '@tanstack/react-query';
import { getGameLiveDetails } from '../../../services/nflSchedule';
import { gamePhase } from '../../../lib/liveProjection';

/** Nothing changes once every game is final, so stop asking. */
export const scoreboardInterval = details => {
    const games = Object.values(details || {});
    return games.length && games.every(g => gamePhase(g) === 'DONE') ? false : 60_000;
};

/**
 * Polls ESPN scoreboard every 60s while the window is focused and games remain. Returns
 *   { [teamAbbr]: { period, displayClock, score, statusName } }
 * for the given NFL week.
 */
export const useGameLiveDetails = (week, season) => {
    const { data, isLoading, error, dataUpdatedAt } = useQuery({
        queryKey: ['gameLiveDetails', season, week],
        queryFn: () => getGameLiveDetails(week, season),
        enabled: !!week && !!season,
        refetchInterval: query => scoreboardInterval(query.state.data),
        refetchIntervalInBackground: false,
        staleTime: 30_000,
    });

    return {
        details: data || {},
        isLoading,
        error, updatedAt: dataUpdatedAt,
    };
};

export default useGameLiveDetails;
