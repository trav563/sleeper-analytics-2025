import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { Outlet, useParams, useLocation } from 'react-router-dom';
import { useSleeper } from '../context/SleeperContext';
import { useLeagueData } from '../features/league/hooks/useLeagueData';
import { deriveCurrentWeek, isSeasonStarted, lastCompletedWeek } from '../utils/seasonState';
import { pageKey } from '../utils/pageKey';
import LeagueTabs from '../components/layout/LeagueTabs';
import RouteErrorBoundary from '../components/RouteErrorBoundary';
import ErrorState from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Skeleton';

const PageSkeleton = () => (
    <div className="space-y-4" role="status">
        <span className="sr-only">Loading league data</span>
        <Skeleton className="h-14 rounded-lg" />
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
    </div>
);

const LeagueLayout = () => {
    const { leagueId } = useParams();
    const location = useLocation();
    const { user, loadHistory, findChainContaining, selectActiveChain } = useSleeper();
    const { league, rosters, users, players, state, matchups, tradedPicks, drafts, loading, loadingCore, error, refresh, scoresUpdatedAt, scoresError, gameStatusError } = useLeagueData(leagueId);

    useEffect(() => {
        if (!leagueId) return;
        // Prefer the pre-walked chain that contains this league so the season
        // selector exposes both prior AND future seasons. Fall back to walking
        // backward from the URL leagueId for deep-linked leagues outside the
        // user's getLeagues list.
        const cached = findChainContaining(leagueId);
        if (cached?.length) {
            selectActiveChain(cached);
        } else {
            loadHistory(leagueId, user?.user_id);
        }
    }, [leagueId, user, loadHistory, findChainContaining, selectActiveChain]);

    const currentWeek = deriveCurrentWeek(league, state);
    const seasonStarted = isSeasonStarted(league, state);
    const historicalSeason = league?.season && state?.season && Number(league.season) < Number(state.season);

    // Standings is the one page that never looks a player up.
    const waiting = loadingCore || (loading && !location.pathname.endsWith('/standings'));

    if (error) {
        return (
            <ErrorState
                className="h-[calc(100vh-4rem)]"
                message={`Error loading league data: ${error.message}`}
                onRetry={refresh}
            />
        );
    }

    return (
        <>
            {/* React 19 hoists these into <head> natively — no Helmet needed. */}
            <title>{league ? `${league.name} Analysis | League Analysis` : 'League Analysis'}</title>
            <meta name="description" content={league ? `View trade analysis, power rankings, and draft ROI for ${league.name}.` : "View trade analysis, power rankings, and draft ROI for your fantasy league."} />
            <meta property="og:title" content={league ? `${league.name} Analysis | League Analysis` : 'League Analysis'} />
            <meta property="og:description" content={league ? `View trade analysis, power rankings, and draft ROI for ${league.name}.` : "View trade analysis, power rankings, and draft ROI for your fantasy league."} />
            <meta property="og:image" content="/favicon.png" />
            <meta property="og:type" content="website" />
            <meta property="og:url" content={window.location.href} />
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={league ? `${league.name} Analysis | League Analysis` : 'League Analysis'} />
            <meta name="twitter:description" content={league ? `View trade analysis, power rankings, and draft ROI for ${league.name}.` : "View trade analysis, power rankings, and draft ROI for your fantasy league."} />
            <meta name="twitter:image" content="/favicon.png" />

            <LeagueTabs />
            <div className="flex items-center justify-between gap-2 text-xs text-text-dim mb-1 md:mb-3" role="status">
                <span className="min-w-0 truncate tnum">
                    {loadingCore ? 'Loading…' : <>
                    <span className="hidden md:inline">{league?.season} · </span>
                    {historicalSeason ? 'Season complete' : lastCompletedWeek(league, state) ? `Through Week ${lastCompletedWeek(league, state)}` : 'No completed weeks yet'}
                    {scoresError ? <span className="text-warn"> · Scores may be out of date</span> : scoresUpdatedAt ? ` · Updated ${new Date(scoresUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ' · Scores unavailable'}
                    </>}
                </span>
                <button type="button" className="shrink-0 grid place-items-center w-11 h-11 -mr-3 text-signal" onClick={refresh} aria-label="Refresh data" title="Refresh data"><RefreshCw className="w-4 h-4" /></button>
            </div>
            {gameStatusError && <p role="status" className="text-sm text-warn mb-4">Game status is unavailable or stale. Live indicators and lineup recommendations may be unavailable.</p>}
            <div key={pageKey(location.pathname)} className="min-h-[50vh] animate-fade-in">
                    <RouteErrorBoundary resetKey={location.pathname}>
                    {waiting ? <PageSkeleton /> : <Outlet context={{
                        league,
                        rosters,
                        users,
                        players,
                        user,
                        state,
                        currentWeek,
                        seasonStarted,
                        completedWeek: lastCompletedWeek(league, state),
                        scoresUpdatedAt, scoresError,
                        matchups,
                        tradedPicks,
                        drafts,
                        loading,
                        error
                    }} />}
                    </RouteErrorBoundary>
            </div>
        </>
    );
};

export default LeagueLayout;
