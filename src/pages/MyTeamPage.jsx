import { useLeagueView } from '../hooks/useLeagueView';
import { useMarketValues } from '../features/tools/hooks/useMarketValues';
import { useState, useEffect, useMemo } from 'react';
import { useOutletContext, useParams, useSearchParams, Link } from 'react-router-dom';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';

import RosterDetail from '../features/league/components/RosterDetail';
import LineupOptimizer from '../features/team/components/LineupOptimizer';
import RosterConstruction from '../features/team/components/RosterConstruction';
import AssetLedger from '../features/team/components/AssetLedger';
import SeasonOutlook from '../features/team/components/SeasonOutlook';
import SeasonInjuryLog from '../features/team/components/SeasonInjuryLog';
import InjuryImpact from '../features/team/components/InjuryImpact';
import { useSeasonMatchups } from '../features/analytics/hooks/useSeasonMatchups';
import { usePowerRankings } from '../features/analytics/hooks/usePowerRankings';
import { usePlayoffOdds } from '../features/dashboard/hooks/usePlayoffOdds';
import { useWeekProjections } from '../features/league/hooks/useWeekProjections';
import { useSeasonInjuries } from '../features/team/hooks/useSeasonInjuries';
import { useSeasonParticipation } from '../features/team/hooks/useSeasonParticipation';
import { useSeasonProjections } from '../features/league/hooks/useSeasonProjections';
import { summarizeInjuryImpact } from '../utils/injuryImpact';

import { fetchLeagueRosters } from '../utils/sleeper';

/** Phones show one section at a time; wider screens show them all. */
const PHONE_TABS = [
    { value: 'roster', label: 'Roster' },
    { value: 'lineup', label: 'Start/Sit' },
    { value: 'outlook', label: 'Outlook' },
    { value: 'injuries', label: 'Injuries' },
    { value: 'assets', label: 'Assets' },
];

/**
 * The team page. /my-team follows the league viewing selection, defaulting
 * to an owned roster. /team/:rosterId only browses one; it never changes that selection. One implementation either way — the roster
 * view plus the analysis sections.
 */
const MyTeamPage = () => {
    const { rosterId } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();
    const showAll = useMediaQuery('(min-width: 768px)');
    const tab = PHONE_TABS.some(t => t.value === searchParams.get('tab')) ? searchParams.get('tab') : 'roster';
    const show = name => showAll || tab === name;
    const choosingTeam = !rosterId && searchParams.get('choose-team') === '1';
    const ctx = useOutletContext();
    const {
        league, rosters, users, players, state, user,
        matchups: currentWeekMatchups, currentWeek, tradedPicks, drafts,
    } = ctx || {};

    const { roster: viewedRoster, selectRoster } = useLeagueView(league?.league_id, rosters, user, currentWeek);
    const roster = rosterId ? rosters?.find(r => r.roster_id === Number(rosterId)) : viewedRoster;

    const isSuperflex = (league?.roster_positions || []).filter(p => p === 'QB' || p === 'SUPER_FLEX').length >= 2;
    const { seasonMatchups } = useSeasonMatchups(league?.league_id, currentWeek);
    // Whole regular season (Sleeper posts matchup pairings in advance), so the
    // outlook can see the schedule beyond the current week. Same query keys as
    // above, so React Query dedupes the overlap.
    const playoffStart = league?.settings?.playoff_week_start || 15;
    const { seasonMatchups: fullSchedule } = useSeasonMatchups(league?.league_id, playoffStart - 1, { includeIncomplete: true });
    const { projFor } = useWeekProjections(league?.season, currentWeek, league?.scoring_settings);
    const { rankings, ranked } = usePowerRankings(seasonMatchups, rosters, users, league);
    const { injuriesByWeek, updated: injuriesUpdated, unavailable: injuriesUnavailable } = useSeasonInjuries(league?.season);
    // Separate from the injury report on purpose: a Sleeper outage must not
    // take the log down, and without this the model simply loses its one way of
    // spotting weeks on injured reserve.
    const { participationByWeek, leftEarlyByWeek } = useSeasonParticipation(league?.season);
    // The prior behind every injury baseline, so a player hurt early still has
    // an estimate of what he was worth.
    const { projectedPpg } = useSeasonProjections(league?.season, league?.scoring_settings);

    const { data: marketValues, snapshot: marketSnapshot } = useMarketValues(league, rosters?.length);
    const injuryImpact = useMemo(() => (injuriesByWeek && rosters?.length
        ? summarizeInjuryImpact({
            seasonMatchups, injuriesByWeek, rosters, players, season: league?.season, marketValues,
            participationByWeek, leftEarlyByWeek, rosterPositions: league?.roster_positions, projectedPpg,
        })
        : null), [injuriesByWeek, rosters, seasonMatchups, players, league?.season, marketValues,
        participationByWeek, leftEarlyByWeek, league?.roster_positions, projectedPpg]);

    const [prevSeasonRosters, setPrevSeasonRosters] = useState(null);
    useEffect(() => {
        if (!league?.previous_league_id) return;
        let cancelled = false;
        fetchLeagueRosters(league.previous_league_id)
            .then((data) => { if (!cancelled && data) setPrevSeasonRosters(data); })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [league?.previous_league_id]);

    const { odds, isProjection } = usePlayoffOdds(
        league, rosters, currentWeek, marketValues, state?.season_type || 'regular', prevSeasonRosters
    );

    // Let visitors explicitly switch the shared league selection.
    if (rosters?.length && (choosingTeam || (!rosterId && !roster && !user?.user_id))) {
        return <section className="space-y-4"><h1 className="text-2xl font-bold">Choose a team</h1><p className="text-sm text-text-dim">Select a roster to view its lineup, players, and dynasty assets.</p><div className="grid sm:grid-cols-2 gap-3">{rosters.map(r => <Link key={r.roster_id} to={`/league/${league.league_id}/my-team`} onClick={() => selectRoster(r.roster_id)} className="min-h-12 p-4 bg-bg-1 border border-line rounded-lg text-sm font-semibold">{users?.find(u => u.user_id === r.owner_id)?.metadata?.team_name || users?.find(u => u.user_id === r.owner_id)?.display_name || `Team ${r.roster_id}`}</Link>)}</div></section>;
    }

    if (rosters?.length && !roster) {
        return (
            <div className="text-center p-12 space-y-3 bg-bg-1 rounded-xl border border-line">
                <h3 className="font-display text-lg font-semibold text-text">No team found</h3>
                <p className="text-sm text-text-dim max-w-md mx-auto">
                    This roster is unavailable. Choose another team to view its lineup and analysis.
                </p>
                <Link to={`/league/${league.league_id}/my-team?choose-team=1`} className="inline-flex min-h-11 items-center text-signal">Choose a team</Link>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {!rosterId && <Link className="hidden md:inline-flex items-center min-h-11 text-sm text-signal" to={`/league/${league.league_id}/my-team?choose-team=1`}>Change team</Link>}
            <RosterDetail
                league={league}
                rosters={rosters}
                users={users}
                players={players}
                state={state}
                roster={roster}
                currentWeekMatchups={currentWeekMatchups}
                seasonMatchups={seasonMatchups}
                showBack={!!rosterId}
                showRoster={show('roster')}
                showOutlook={show('outlook')}
                belowHero={!showAll && <SegmentedTabs label="Team sections" tabs={PHONE_TABS} value={tab} onChange={next => setSearchParams({ tab: next }, { replace: true })} />}
            />

            {show('lineup') && <LineupOptimizer
                league={league}
                roster={roster}
                players={players}
                week={currentWeek}
                projFor={projFor}
                isHistoricalSeason={Number(league?.season) < Number(state?.season)}
            />}

            {show('outlook') && <SeasonOutlook
                league={league}
                roster={roster}
                users={users}
                rosters={rosters}
                odds={odds}
                isProjection={isProjection}
                rankings={rankings}
                ranked={ranked}
                fullSchedule={fullSchedule}
                currentWeek={currentWeek}
            />}

            {show('injuries') && <InjuryImpact
                summary={injuryImpact?.byRoster?.[roster?.roster_id]}
                teamCount={rosters?.length}
                medianWeeksMissed={injuryImpact?.medianWeeksMissed}
                valuesKnown={injuryImpact?.valuesKnown}
            />}

            {show('injuries') && <SeasonInjuryLog
                league={league}
                roster={roster}
                players={players}
                seasonMatchups={seasonMatchups}
                injuriesByWeek={injuriesByWeek}
                participationByWeek={participationByWeek}
                leftEarlyByWeek={leftEarlyByWeek}
                updated={injuriesUpdated}
                unavailable={injuriesUnavailable}
            />}

            {show('assets') && <div className="grid lg:grid-cols-2 gap-5">
                <RosterConstruction
                    roster={roster}
                    players={players}
                    marketValues={marketValues}
                />
                <AssetLedger
                    seasonMatchups={seasonMatchups}
                    marketSnapshot={marketSnapshot}
                    league={league}
                    rosters={rosters}
                    roster={roster}
                    players={players}
                    tradedPicks={tradedPicks}
                    drafts={drafts}
                    marketValues={marketValues}
                    isSuperflex={isSuperflex}
                />
            </div>}
        </div>
    );
};

export default MyTeamPage;
