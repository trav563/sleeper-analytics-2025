import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

/** Who actually appeared in an NFL game each week, served by
 * api/participation.js. Returns null rather than throwing: without it the
 * injury model falls back to treating every unreported week as a healthy one,
 * which is what it did before this existed. */
export function useSeasonParticipation(season, enabled = true) {
    const { data, isLoading, error } = useQuery({
        queryKey: ['seasonParticipation', String(season)],
        queryFn: async () => {
            const response = await fetch(`/api/participation?season=${encodeURIComponent(season)}`);
            if (!response.ok) throw new Error('Participation data unavailable');
            return response.json();
        },
        enabled: enabled && !!season,
        staleTime: 3 * 60 * 60 * 1000, // Past weeks never change.
        gcTime: 24 * 60 * 60 * 1000,
        retry: 1,
    });
    // Sets, because every baseline asks "was this player in this week's list?"
    // across ~1,500 ids a week.
    const participationByWeek = useMemo(() => {
        if (!data?.weeks) return null;
        return Object.fromEntries(Object.entries(data.weeks).map(([week, ids]) => [week, new Set(ids)]));
    }, [data]);
    // Who took the field and left it again. Absent where the endpoint predates
    // this, which leaves those weeks reading as healthy, as they used to.
    const leftEarlyByWeek = useMemo(() => {
        if (!data?.leftEarly) return null;
        return Object.fromEntries(Object.entries(data.leftEarly).map(([week, ids]) => [week, new Set(ids)]));
    }, [data]);
    return { participationByWeek, leftEarlyByWeek, loading: isLoading, unavailable: !!error };
}
