import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { fetchSleeper } from '../../../utils/sleeper';
import { playerGameLogs } from '../../../utils/playerParticipation';

// Defined once: an inline combine is a new function every render, which re-ran
// playerGameLogs over every player and week each time.
const combine = results => ({
    weekly: results.map(r => r.data),
    loading: results.some(r => r.isLoading), error: results.some(r => r.isError),
});

export function useCompletedPlayerStats(season, completedWeek, scoringSettings) {
    const weeks = season ? Array.from({ length: completedWeek || 0 }, (_, i) => i + 1) : [];
    const { weekly, loading, error } = useQueries({
        queries: weeks.map(week => ({
            queryKey: ['playerWeekStats', season, week],
            queryFn: () => fetchSleeper(`/stats/nfl/regular/${season}/${week}`),
            staleTime: 60 * 60 * 1000,
        })),
        combine,
    });
    const logs = useMemo(
        () => playerGameLogs(Object.fromEntries(weekly.map((data, i) => [i + 1, data])), scoringSettings),
        [weekly, scoringSettings]
    );
    return { logs, loading, error };
}
