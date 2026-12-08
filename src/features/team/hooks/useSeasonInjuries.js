import { useQuery } from '@tanstack/react-query';

/** The season's official weekly injury report, served by api/injury-report.js.
 * Returns empty rather than throwing: the injury sections are additive, so a
 * proxy outage must never take the team page down with it. */
export function useSeasonInjuries(season, enabled = true) {
    const { data, isLoading, error } = useQuery({
        queryKey: ['seasonInjuries', String(season)],
        queryFn: async () => {
            const response = await fetch(`/api/injury-report?season=${encodeURIComponent(season)}`);
            if (!response.ok) throw new Error('Injury report unavailable');
            return response.json();
        },
        enabled: enabled && !!season,
        staleTime: 3 * 60 * 60 * 1000, // The report changes at most daily.
        gcTime: 24 * 60 * 60 * 1000,
        retry: 1,
    });
    return {
        injuriesByWeek: data?.weeks || null,
        updated: data?.updated || null,
        loading: isLoading,
        unavailable: !!error,
    };
}
