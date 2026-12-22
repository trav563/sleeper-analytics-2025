import { useTrackWinProbability } from './useWinProbabilityHistory';
import { useGameLiveDetails } from '../../dashboard/hooks/useGameLiveDetails';
import { useEffect, useRef } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deriveCurrentWeek } from '../../../utils/seasonState';
import {
    fetchNFLState,
    fetchLeagueUsers,
    fetchLeagueRosters,
    fetchLeagueMatchups,
    fetchNFLPlayers,
    fetchLeague,
    fetchTradedPicks,
    fetchLeagueDrafts
} from '../../../utils/sleeper';

export function useLeagueData(leagueId) {
    const queryClient = useQueryClient();

    // 1. NFL State (Needed for Matchups Week)
    const { data: state, isLoading: loadingState, error: errorState } = useQuery({
        queryKey: ['nflState'],
        queryFn: fetchNFLState,
        staleTime: 60000, refetchInterval: 60000, refetchIntervalInBackground: false,
    });

    // 2. Players Master List (Cache: 24h)
    const { data: players, isLoading: loadingPlayers, error: errorPlayers } = useQuery({
        queryKey: ['nflPlayers'],
        queryFn: fetchNFLPlayers,
        staleTime: 24 * 60 * 60 * 1000, // 24 hours
        gcTime: 24 * 60 * 60 * 1000, // Keep in memory
    });

    // 3. League Data Group (Cache: 1h)
    const { data: league, isLoading: loadingLeague, error: errorLeague } = useQuery({
        queryKey: ['league', leagueId],
        queryFn: () => fetchLeague(leagueId),
        enabled: !!leagueId,
        staleTime: 60 * 60 * 1000, // 1 hour
    });

    const { data: users, isLoading: loadingUsers, error: errorUsers } = useQuery({
        queryKey: ['leagueUsers', leagueId],
        queryFn: () => fetchLeagueUsers(leagueId),
        enabled: !!leagueId,
        staleTime: 60 * 60 * 1000, // 1 hour
    });

    const { data: rosters, isLoading: loadingRosters, error: errorRosters } = useQuery({
        queryKey: ['leagueRosters', leagueId],
        queryFn: () => fetchLeagueRosters(leagueId),
        enabled: !!leagueId,
        staleTime: 60 * 60 * 1000, // 1 hour
    });

    const { data: tradedPicks, isLoading: loadingPicks, error: errorPicks } = useQuery({
        queryKey: ['tradedPicks', leagueId],
        queryFn: () => fetchTradedPicks(leagueId),
        enabled: !!leagueId,
        staleTime: 60 * 60 * 1000, // 1 hour
    });

    const { data: drafts } = useQuery({
        queryKey: ['leagueDrafts', leagueId],
        queryFn: () => fetchLeagueDrafts(leagueId),
        enabled: !!leagueId,
        staleTime: 60 * 60 * 1000, // 1 hour — drafts rarely change
    });

    // Shared derivation: anchors to week 1 before kickoff instead of
    // following Sleeper's PRESEASON display_week.
    const displayWeek = deriveCurrentWeek(league, state);

    const { details: liveDetails, error: gameStatusError } = useGameLiveDetails(displayWeek, league?.season);
    const gamesActive = Object.values(liveDetails).some(g => ['STATUS_IN_PROGRESS', 'STATUS_HALFTIME', 'STATUS_END_PERIOD'].includes(g.statusName));

    // 4. Matchups (Dynamic Cache)
    // The display week only has live scores during the regular season of the
    // league's own season. Historical leagues and the offseason/preseason serve
    // immutable data, so cache those for 24h and skip the CDN cache-bust.
    const isLiveWeek =
        state?.season_type === 'regular' &&
        (!league?.season || !state?.season || league.season === state.season);
    const matchupsStaleTime = isLiveWeek ? 60 * 1000 : 24 * 60 * 60 * 1000;
    const finalGames = Object.entries(liveDetails).filter(([, game]) => ['STATUS_FINAL', 'STATUS_FULL_TIME'].includes(game.statusName)).map(([team]) => team).sort().join(',');
    const previousFinals = useRef(null);
    useEffect(() => {
        const key = `${leagueId}:${displayWeek}`;
        const previous = previousFinals.current;
        // Fetch the final score even when the last active game ends and polling stops.
        if (isLiveWeek && previous?.key === key && previous.finals !== finalGames) {
            queryClient.invalidateQueries({ queryKey: ['leagueMatchups', leagueId, displayWeek] });
        }
        previousFinals.current = { key, finals: finalGames };
    }, [leagueId, displayWeek, finalGames, isLiveWeek, queryClient]);

    const { data: matchups, isLoading: loadingMatchups, error: errorMatchups, dataUpdatedAt: scoresUpdatedAt } = useQuery({
        queryKey: ['leagueMatchups', leagueId, displayWeek],
        // fresh=true bypasses the CDN edge cache so live scores aren't stale
        queryFn: () => fetchLeagueMatchups(leagueId, displayWeek, isLiveWeek),
        enabled: !!leagueId && !!displayWeek,
        staleTime: matchupsStaleTime,
        refetchInterval: isLiveWeek && gamesActive ? 60000 : false,
        refetchIntervalInBackground: false,
    });

    useTrackWinProbability(leagueId, isLiveWeek);

    // Aggregate Loading & Error States.
    // loadingCore excludes the ~5MB players blob so pages can render league
    // data while it downloads; `loading` keeps the old all-in gate for
    // existing consumers.
    const loadingCore = loadingState || loadingLeague || loadingUsers || loadingRosters || loadingPicks || loadingMatchups;
    const loading = loadingCore || loadingPlayers;

    // A failed background refresh keeps the last good data on screen; only
    // data we never received is worth replacing the page with an error.
    const error = (!state && errorState) || (!players && errorPlayers) || (!league && errorLeague) || (!users && errorUsers)
        || (!rosters && errorRosters) || (!tradedPicks && errorPicks) || (!matchups && errorMatchups);

    // Invalidate this league's queries (and shared NFL state) to force a
    // refetch. The players blob is excluded — it changes daily at most.
    const refresh = () => {
        queryClient.invalidateQueries({ queryKey: ['nflState'] });
        queryClient.invalidateQueries({ queryKey: ['league', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['leagueUsers', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['leagueRosters', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['tradedPicks', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['leagueDrafts', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['leagueMatchups', leagueId] });
        queryClient.invalidateQueries({ queryKey: ['weekProjections', league?.season] });
        queryClient.invalidateQueries({ queryKey: ['gameLiveDetails', league?.season] });
    };

    return {
        state,
        users,
        rosters,
        matchups,
        players,
        league,
        tradedPicks,
        drafts,
        loading,
        loadingCore,
        loadingPlayers,
        error: error ? { message: 'Failed to load data' } : null, // Simplify error object
        refresh, scoresUpdatedAt, scoresError: !!errorMatchups, gameStatusError
    };
}
