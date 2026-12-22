import { leagueRecords } from '../../../utils/leagueRecords';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { displayTeamName, avatarUrl } from '../../../utils/nflData';
import { findOpponent, headToHeadGames, noOpponentLabel } from '../../../utils/findOpponent';
import { WinProbabilityBadge } from '../../../components/ui/WinProbabilityBadge';
import { Pip } from '../../../components/ui/Pip';
import { PlayerHeadshot } from '../../../components/ui/PlayerHeadshot';
import { LiveDot } from '../../../components/ui/LiveDot';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { computeWinProbability } from '../../../lib/winProbability';
import { useGameLiveDetails } from '../../dashboard/hooks/useGameLiveDetails';
import { useWeekProjections } from '../hooks/useWeekProjections';
import { useWinProbabilitySamples } from '../hooks/useWinProbabilityHistory';
import { matchupProbabilityPoints } from '../../../lib/winProbabilityHistory';
import { slotLabel } from '../../../utils/slotLabel';
import { fetchLeagueRosters } from '../../../utils/sleeper';
import { useSeasonMatchups } from '../../analytics/hooks/useSeasonMatchups';
import { matchupStatus, remainingStarters } from '../../../lib/matchupStatus';
import { projectMatchup, starterPoints, gamePhase, formatProjection, estimateUnavailableMessage } from '../../../lib/liveProjection';
import { WinProbabilityChart } from './WinProbabilityChart';

/* ---------- helpers ---------- */
const bucketStarter = (m, idx, players, gameStatuses) => {
    const pid = m?.starters?.[idx];
    if (!pid || pid === '0') return { status: 'EMPTY', live: false };
    const player = players?.[pid];
    if (!player?.team) return { status: 'UNKNOWN', live: false };
    if (Object.keys(gameStatuses).length && !gameStatuses[player.team]) return { status: 'BYE', live: false };
    const gameStatus = gameStatuses[player.team];
    const phase = gamePhase({ statusName: gameStatus });
    return { status: phase, live: phase === 'LIVE' };
};

const TABS = [
    { value: 'side', label: 'Side by side' },
    { value: 'box', label: 'Box score' },
    { value: 'history', label: 'History' },
];

const orderedPositions = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF'];

/* ---------- main component ---------- */
const MatchupDetail = ({ league, rosters, users, players, week, currentNFLWeek, isHistoricalSeason, onWeekChange, viewMatchups, seasonMatchups, selectedRosterId, onSelectRoster, completedWeek = 0, ownTeam = false, recordsLoading = false, recordsError = null }) => {
    const navigate = useNavigate();
    const records = leagueRecords(rosters, seasonMatchups, league);
    const shortRecord = id => { const r = !recordsLoading && !recordsError && records.find(t => t.rosterId === id); return r?.complete ? r.record : '—'; };
    const recordLabel = id => { if (recordsLoading) return 'Record loading…'; if (recordsError) return 'Record unavailable'; const r = records.find(t => t.rosterId === id); return `${r?.complete ? r.record : '—'} · through W${r?.throughWeek ?? 0}`; };
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = TABS.some(t => t.value === searchParams.get('tab')) ? searchParams.get('tab') : 'side';
    const setTab = next => setSearchParams(prev => { const p = new URLSearchParams(prev); p.set('tab', next); return p; }, { replace: true });

    const { details: liveDetails, error: gameError } = useGameLiveDetails(week, league?.season);
    const gameStatuses = useMemo(() => {
        const map = {};
        Object.entries(liveDetails || {}).forEach(([abbr, d]) => {
            map[abbr] = d.statusName;
        });
        return map;
    }, [liveDetails]);

    /* Build the list of distinct matchup pairs this week for the picker. */
    const matchupPairs = useMemo(() => {
        if (!Array.isArray(viewMatchups) || !rosters) return [];
        const byId = new Map();
        viewMatchups.forEach((m) => {
            if (m.matchup_id == null) return;
            if (!byId.has(m.matchup_id)) byId.set(m.matchup_id, []);
            byId.get(m.matchup_id).push(m);
        });
        return Array.from(byId.values())
            .filter((pair) => pair.length === 2)
            .map(([a, b]) => {
                const ar = rosters.find((r) => r.roster_id === a.roster_id);
                const br = rosters.find((r) => r.roster_id === b.roster_id);
                const au = users?.find((u) => u.user_id === ar?.owner_id);
                const bu = users?.find((u) => u.user_id === br?.owner_id);
                return { a, b, ar, br, au, bu };
            })
            .sort((p, q) => (p.ar?.roster_id || 0) - (q.ar?.roster_id || 0));
    }, [viewMatchups, rosters, users]);

    /* Resolve the focus matchup from the selected roster id. */
    const { myRoster, myMatchup, oppRoster, oppMatchup, myUser, oppUser } = useMemo(() => {
        if (!viewMatchups || !rosters) return {};
        const myRoster =
            rosters.find((r) => r.roster_id === selectedRosterId) || rosters[0];
        if (!myRoster) return {};
        const myMatchup = viewMatchups.find((m) => m.roster_id === myRoster.roster_id);
        if (!myMatchup) return { myRoster };
        const oppMatchup = findOpponent(viewMatchups, myMatchup);
        const oppRoster = oppMatchup ? rosters.find((r) => r.roster_id === oppMatchup.roster_id) : null;
        const myUser = users?.find((u) => u.user_id === myRoster.owner_id);
        const oppUser = oppRoster ? users?.find((u) => u.user_id === oppRoster.owner_id) : null;
        return { myRoster, myMatchup, oppRoster, oppMatchup, myUser, oppUser };
    }, [viewMatchups, rosters, users, selectedRosterId]);

    const h2hHistory = useMemo(
        () => headToHeadGames(seasonMatchups, myRoster?.roster_id, oppRoster?.roster_id),
        [seasonMatchups, myRoster, oppRoster]
    );

    /* Last season's meetings, fetched only once History is opened. Roster ids
       can change hands between seasons, so both sides are matched by owner. */
    const prevLeagueId = tab === 'history' && oppRoster ? league?.previous_league_id : null;
    const { data: prevRosters, isLoading: prevRostersLoading } = useQuery({
        queryKey: ['leagueRosters', prevLeagueId], queryFn: () => fetchLeagueRosters(prevLeagueId),
        enabled: !!prevLeagueId, staleTime: Infinity,
    });
    const { seasonMatchups: prevMatchups, loading: prevMatchupsLoading, error: prevError } = useSeasonMatchups(prevLeagueId, 17);
    const historyLoading = !!prevLeagueId && (prevRostersLoading || prevMatchupsLoading);
    const seriesHistory = useMemo(() => {
        const idOf = roster => prevRosters?.find(r => r.owner_id && r.owner_id === roster?.owner_id)?.roster_id;
        return headToHeadGames(prevMatchups, idOf(myRoster), idOf(oppRoster))
            .map(g => ({ ...g, season: Number(league?.season) - 1 }));
    }, [prevRosters, prevMatchups, myRoster, oppRoster, league?.season]);

    const allHistory = useMemo(
        () => [...seriesHistory, ...h2hHistory.filter((g) => g.week !== week)].slice(-4).reverse(),
        [seriesHistory, h2hHistory, week]
    );

    /* Slot labels (memoized so positionRows useMemo below has a stable dep). */
    const slotLabels = useMemo(() => league?.roster_positions || [], [league?.roster_positions]);

    /* Build position-by-position rows. Computed unconditionally so we don't
       trip rules-of-hooks; the early-return below skips the render. */
    const { projections, error: projectionError, loading: projectionsLoading } = useWeekProjections(
        league?.season, week, league?.scoring_settings
    );
    const { data: probabilitySamples, isLoading: probabilityLoading, error: probabilityError } = useWinProbabilitySamples({
        leagueId: league?.league_id, season: league?.season, week, enabled: !isHistoricalSeason,
        live: Object.values(liveDetails || {}).some(game => gamePhase(game) === 'LIVE'),
    });
    const probabilityPoints = useMemo(() => matchupProbabilityPoints(probabilitySamples, myMatchup?.matchup_id), [probabilitySamples, myMatchup?.matchup_id]);
    const myProjection = useMemo(() => projectMatchup({ matchup: myMatchup, players, projections, games: liveDetails, isWeekFinal: week > 0 && week <= completedWeek }),
        [myMatchup, players, projections, liveDetails, week, completedWeek]);
    const oppProjection = useMemo(() => projectMatchup({ matchup: oppMatchup, players, projections, games: liveDetails, isWeekFinal: week > 0 && week <= completedWeek }),
        [oppMatchup, players, projections, liveDetails, week, completedWeek]);

    const positionRows = useMemo(() => {
        if (!myMatchup) return [];
        const myStarters = myMatchup.starters || [];
        const oppStarters = oppMatchup?.starters || [];
        const len = Math.max(myStarters.length, oppStarters.length, slotLabels.length);
        const rows = [];
        for (let i = 0; i < len; i++) {
            const slot = slotLabels[i] || '?';
            if (slot === 'BN' || slot === 'TAXI' || slot === 'IR') continue;
            const myPid = myStarters[i];
            const oppPid = oppStarters[i];
            const my = players?.[myPid];
            const opp = players?.[oppPid];
            const myStatus = bucketStarter(myMatchup, i, players, gameStatuses);
            const oppStatus = bucketStarter(oppMatchup, i, players, gameStatuses);
            rows.push({
                slot,
                // Stable identity for React keys — survives the position sort
                // below, unlike the render index.
                slotIndex: i,
                me: my ? {
                    name: `${my.first_name} ${my.last_name}`,
                    team: my.team,
                    pts: starterPoints(myMatchup, i) ?? 0,
                    status: myStatus.status,
                    live: myStatus.live,
                    pid: myPid,
                    proj: projections[myPid],
                } : null,
                opp: opp ? {
                    name: `${opp.first_name} ${opp.last_name}`,
                    team: opp.team,
                    pts: starterPoints(oppMatchup, i) ?? 0,
                    status: oppStatus.status,
                    live: oppStatus.live,
                    pid: oppPid,
                    proj: projections[oppPid],
                } : null,
            });
        }
        return rows.sort((a, b) => {
            const ai = orderedPositions.indexOf(a.slot);
            const bi = orderedPositions.indexOf(b.slot);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });
    }, [myMatchup, oppMatchup, players, gameStatuses, slotLabels, projections]);

    /* Everyone who didn't start, best score first. Taxi and IR can't be started. */
    const benchRows = useMemo(() => {
        const bench = (matchup, roster) => {
            const skip = new Set([...(matchup?.starters || []), ...(roster?.taxi || []), ...(roster?.reserve || [])]);
            return (matchup?.players || []).filter(id => !skip.has(id) && players?.[id]).map(id => ({
                name: `${players[id].first_name} ${players[id].last_name}`, team: players[id].team,
                pts: matchup.players_points?.[id] ?? 0, status: players[id].position, pid: id, proj: projections[id],
            })).sort((a, b) => b.pts - a.pts || (b.proj || 0) - (a.proj || 0));
        };
        const mine = bench(myMatchup, myRoster), theirs = bench(oppMatchup, oppRoster);
        return Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => [mine[i], theirs[i]]);
    }, [myMatchup, oppMatchup, myRoster, oppRoster, players, projections]);

    /* No matchup found */
    if (!myMatchup) {
        return (
            <section className="space-y-3">
                <Back onClick={() => navigate(-1)} />
                <div className="bg-bg-1 rounded-xl border border-line p-8 shadow-card text-center">
                    <p className="font-display text-lg font-semibold text-text">No matchup found</p>
                    <p className="text-sm text-text-dim mt-1">
                        No matchup data for week <span className="tnum">{week}</span> yet.
                    </p>
                </div>
            </section>
        );
    }

    /* Score bookkeeping. */
    const myScore = myMatchup.points || 0;
    const oppScore = oppMatchup?.points || 0;

    const projectionsAvailable = myProjection.available && oppProjection.available;
    const winProb = projectionsAvailable ? computeWinProbability({
        myCurrent: myScore,
        oppCurrent: oppScore,
        myProjRemaining: myProjection.remaining,
        oppProjRemaining: oppProjection.remaining,
    }) : null;
    const myProjFinal = myProjection.final;
    const oppProjFinal = oppProjection.final;
    // Before anyone has scored, a live margin is always 0.0 — which reads as
    // broken next to a projection-based win probability. Show the PROJECTED
    // margin until real points exist, and label it as such.
    const hasScored = myScore !== 0 || oppScore !== 0;
    const marginValue = hasScored ? myScore - oppScore : projectionsAvailable ? myProjFinal - oppProjFinal : null;
    const margin = marginValue == null ? '—' : marginValue.toFixed(1);
    const marginLabel = hasScored ? 'Margin' : 'Proj margin';
    // Tone from the margin's own sign, not from `winning` — at 0-0 `winning`
    // is false, which rendered a "+0.0" in red.
    const marginTone = marginValue > 0 ? 'good' : marginValue < 0 ? 'bad' : 'mute';

    const winning = !!oppMatchup && myScore > oppScore;
    const status = matchupStatus({ matchups: oppMatchup ? [myMatchup, oppMatchup] : [myMatchup], players, games: liveDetails, week, completedWeek });
    const outcome = status === 'Final' && oppMatchup
        ? myScore > oppScore ? 'Win' : myScore < oppScore ? 'Loss' : 'Tie'
        : null;
    const remainingMine = remainingStarters(myMatchup, players, liveDetails, status === 'Final');
    const totalSlots = (myMatchup.starters || []).filter(id => id && id !== '0').length;
    const anyLive = status === 'Live';

    // (slotLabels + positionRows now computed above the early return)

    const myHue = myRoster ? Number(myRoster.roster_id) * 47 % 360 : 0;
    const oppHue = oppRoster ? Number(oppRoster.roster_id) * 47 % 360 : 180;

    const weekOptions = Array.from({ length: 18 }, (_, i) => i + 1);

    return (
        <section className="space-y-4 md:space-y-5 md:pb-10">
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="hidden md:block"><Back onClick={() => navigate(-1)} /></div>
                {onWeekChange && (
                    <label className="inline-flex items-center gap-2 bg-bg-2 px-2.5 py-1 rounded-md border border-line">
                        <span className="font-mono text-xs uppercase tracking-wider text-text-mute">Week</span>
                        <select
                            className="bg-transparent text-sm font-semibold text-text border-none focus:ring-0 focus:outline-none cursor-pointer py-1 pr-6 tnum"
                            value={week}
                            onChange={(e) => onWeekChange(e.target.value)}
                        >
                            {weekOptions.map((w) => (
                                <option key={w} value={w}>
                                    {w}{currentNFLWeek && w === currentNFLWeek ? (isHistoricalSeason ? ' (Final)' : ' (Current)') : ''}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>

            {/* Matchup picker — horizontal scroll of all pairs this week */}
            {matchupPairs.length > 1 && (
                <div className="space-y-2">
                    <div className="hidden md:block font-mono text-xs uppercase tracking-wider text-text-mute">
                        Week <span className="tnum text-text-dim">{week}</span> · {matchupPairs.length} matchups
                    </div>
                    <div
                        className="flex gap-2 overflow-x-auto pb-1"
                        style={{ scrollbarWidth: 'none' }}
                    >
                        {matchupPairs.map((p) => {
                            const isActive = p.ar?.roster_id === myRoster?.roster_id || p.br?.roster_id === myRoster?.roster_id;
                            const aWin = (p.a.points || 0) > (p.b.points || 0);
                            return (
                                <button
                                    key={p.a.matchup_id}
                                    type="button"
                                    onClick={() => onSelectRoster?.(p.ar?.roster_id)}
                                    className={`shrink-0 min-w-[200px] rounded-md border p-2.5 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-signal ${
                                        isActive
                                            ? 'bg-bg-2 border-signal'
                                            : 'bg-bg-1 border-line hover:border-line-strong hover:bg-bg-2/60'
                                    }`}
                                    aria-pressed={isActive}
                                >
                                    <PairRow
                                        roster={p.ar}
                                        user={p.au}
                                        score={p.a.points || 0}
                                        winning={aWin}
                                    />
                                    <PairRow
                                        roster={p.br}
                                        user={p.bu}
                                        score={p.b.points || 0}
                                        winning={!aWin}
                                    />
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Hero ribbon */}
            <header
                className="rounded-xl border border-line p-4 md:p-6 shadow-card"
                style={{
                    background: `
                        radial-gradient(circle at 10% 0%, oklch(62% 0.18 ${myHue} / 0.25), transparent 50%),
                        radial-gradient(circle at 90% 100%, oklch(62% 0.18 ${oppHue} / 0.2), transparent 50%),
                        var(--bg-1)
                    `,
                }}
            >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 mb-5">
                    <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-2">
                        {anyLive ? (
                            <>
                                <LiveDot />
                                <span className="font-mono text-xs uppercase tracking-wider font-bold text-signal-2">
                                    Live · Week <span className="tnum">{week}</span>
                                </span>
                            </>
                        ) : (
                            <span className="font-mono text-xs uppercase tracking-wider font-bold text-text-mute">
                                {status === 'Unavailable' ? 'Status unavailable' : status} · Week <span className="tnum">{week}</span>
                            </span>
                        )}
                    </div>
                    <div className={`font-mono text-xs uppercase tracking-wider text-text-dim ${status === 'Final' ? 'hidden md:block' : ''}`}>
                        {remainingMine == null ? 'Players remaining unavailable' : <><span className="tnum">{remainingMine}</span> of <span className="tnum">{totalSlots}</span> players remaining</>}
                    </div>
                    </div>
                    {oppMatchup && <WinProbabilityBadge probability={winProb} outcome={outcome} />}
                </div>

                <div className={oppMatchup ? 'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 md:gap-6 items-center' : ''}>
                    {/* My side */}
                    <div className="text-center md:text-left flex flex-col items-center md:flex-row md:items-center gap-2 md:gap-5 min-w-0">
                        <button
                            type="button"
                            onClick={() => myRoster && navigate(`/league/${league?.league_id}/team/${myRoster.roster_id}`)}
                            className="shrink-0 rounded-full transition-all hover:ring-2 hover:ring-signal/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal"
                            aria-label={`View ${displayTeamName(myUser, myRoster?.roster_id)}`}
                        >
                            {myUser?.avatar ? (
                                <img src={avatarUrl(myUser.avatar)} alt="" className="w-12 h-12 md:w-20 md:h-20 rounded-full ring-1 ring-line" />
                            ) : (
                                <Pip seed={myRoster?.roster_id} name={displayTeamName(myUser, myRoster?.roster_id)} size={48} />
                            )}
                        </button>
                        <div className="min-w-0 w-full md:w-auto">
                            <div className="font-mono text-xs uppercase tracking-wider text-text-dim">
                                <span className="md:hidden">{shortRecord(myRoster?.roster_id)}</span><span className="hidden md:inline">{recordLabel(myRoster?.roster_id)} · {ownTeam ? 'You' : 'Viewing'}</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => myRoster && navigate(`/league/${league?.league_id}/team/${myRoster.roster_id}`)}
                                className="block font-display text-sm md:text-lg font-bold text-text truncate w-full max-w-full md:max-w-[320px] mx-auto md:mx-0 hover:text-signal transition-colors duration-fast md:text-left"
                            >
                                {displayTeamName(myUser, myRoster?.roster_id)}
                            </button>
                            <div
                                className={`tnum font-display text-4xl md:text-6xl font-extrabold tracking-tight leading-none mt-2 ${winning ? 'text-signal' : 'text-text'}`}
                                style={winning ? { textShadow: '0 0 24px rgba(245,179,1,0.33)' } : undefined}
                            >
                                {myScore.toFixed(1)}
                            </div>
                            <div className="font-mono text-xs text-text-mute mt-1.5">
                                {myProjection.isFinal ? 'Final' : 'Est. final'} <span className="tnum">{formatProjection(myProjFinal)}</span>
                            </div>
                        </div>
                    </div>

                    {oppMatchup && <>
                    <div className="font-mono text-xs uppercase tracking-wider text-text-mute font-bold border border-line rounded-sm px-2 py-0.5">VS</div>

                    {/* Opp side */}
                    <div className="text-center md:text-right flex flex-col items-center md:flex-row-reverse md:items-center gap-2 md:gap-5 min-w-0">
                        <button
                            type="button"
                            onClick={() => oppRoster && navigate(`/league/${league?.league_id}/team/${oppRoster.roster_id}`)}
                            className="shrink-0 rounded-full transition-all hover:ring-2 hover:ring-signal/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal"
                            aria-label={`View ${displayTeamName(oppUser, oppRoster?.roster_id)}`}
                        >
                            {oppUser?.avatar ? (
                                <img src={avatarUrl(oppUser.avatar)} alt="" className="w-12 h-12 md:w-20 md:h-20 rounded-full ring-1 ring-line" />
                            ) : (
                                <Pip seed={oppRoster?.roster_id} name={displayTeamName(oppUser, oppRoster?.roster_id)} size={48} />
                            )}
                        </button>
                        <div className="min-w-0 w-full md:w-auto">
                            <div className="font-mono text-xs uppercase tracking-wider text-text-dim">
                                <span className="md:hidden">{shortRecord(oppRoster?.roster_id)}</span><span className="hidden md:inline">{recordLabel(oppRoster?.roster_id)} · Opp</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => oppRoster && navigate(`/league/${league?.league_id}/team/${oppRoster.roster_id}`)}
                                className="block font-display text-sm md:text-lg font-bold text-text truncate w-full max-w-full md:max-w-[320px] mx-auto md:mx-0 md:ml-auto hover:text-signal transition-colors duration-fast md:text-right"
                            >
                                {displayTeamName(oppUser, oppRoster?.roster_id)}
                            </button>
                            <div
                                className={`tnum font-display text-4xl md:text-6xl font-extrabold tracking-tight leading-none mt-2 ${!winning ? 'text-signal' : 'text-text'}`}
                                style={!winning ? { textShadow: '0 0 24px rgba(245,179,1,0.33)' } : undefined}
                            >
                                {oppScore.toFixed(1)}
                            </div>
                            <div className="font-mono text-xs text-text-mute mt-1.5">
                                {oppProjection.isFinal ? 'Final' : 'Est. final'} <span className="tnum">{formatProjection(oppProjFinal)}</span>
                            </div>
                        </div>
                    </div>
                    </>}
                </div>

                {!oppMatchup ? (
                    <p className="text-sm text-text-dim text-center md:text-left mt-4">{noOpponentLabel(viewMatchups)}</p>
                ) : <>
                        <div className="font-mono text-xs uppercase tracking-wider text-text-dim text-center mt-4">
                            {marginLabel} <span className={`tnum font-bold ${
                                marginTone === 'good' ? 'text-good' : marginTone === 'bad' ? 'text-bad' : 'text-text-mute'
                            }`}>
                                {marginValue > 0 ? '+' : ''}{margin}
                            </span>
                        </div>

                {!projectionsAvailable && (
                    <p className="text-xs text-text-mute mt-3">{estimateUnavailableMessage([myProjection, oppProjection], projectionError, projectionsLoading)}</p>
                )}
                {gameError && projectionsAvailable && (
                    <p className="text-xs text-text-mute mt-3">Game clock update delayed; estimates use the last available clock.</p>
                )}
                {/* Win-prob bar */}
                <div className={`mt-5 h-1.5 rounded-full overflow-hidden bg-bg-3 ${outcome ? 'hidden md:block' : ''}`}>
                    <div
                        className="h-full"
                        style={{
                            width: `${Math.round((winProb ?? 0) * 100)}%`,
                            background: `linear-gradient(90deg, var(--signal), var(--good))`,
                        }}
                    />
                </div>
                </>}
            </header>

            {/* Nothing to compare without an opponent: just this team's starters. */}
            {!oppMatchup && (
                <section className="bg-bg-1 rounded-xl border border-line shadow-card overflow-hidden">
                    {positionRows.map((row) => (
                        <div key={row.slotIndex} className="grid grid-cols-[72px_1fr] gap-3 items-center px-4 py-3 border-b border-line last:border-0">
                            <span className="font-mono text-xs font-bold tracking-wider uppercase text-signal">{slotLabel(row.slot)}</span>
                            <PlayerCell side="opp" player={row.me} navigate={navigate} leagueId={league?.league_id} />
                        </div>
                    ))}
                </section>
            )}

            {/* Tabs */}
            {oppMatchup && <SegmentedTabs
                label="Matchup view"
                tabs={TABS}
                value={tab}
                onChange={setTab}
                className="max-w-md"
            />}

            {/* Body: position-by-position table */}
            {oppMatchup && tab === 'side' && (
                <div className="grid lg:grid-cols-[1fr_360px] gap-4">
                    <section className="bg-bg-1 rounded-xl border border-line shadow-card overflow-hidden">
                        <div>
                            {positionRows.map((row) => {
                                const meWin = (row.me?.pts || 0) > (row.opp?.pts || 0);
                                const oppWin = (row.opp?.pts || 0) > (row.me?.pts || 0);
                                return (
                                    <div
                                        key={row.slotIndex}
                                        className="grid grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)] md:grid-cols-[1fr_60px_1fr] gap-2 md:gap-4 items-center px-3 md:px-4 py-3 border-b border-line last:border-0"
                                    >
                                        <PlayerCell side="me" player={row.me} winning={meWin} navigate={navigate} leagueId={league?.league_id} />
                                        <div className="text-center">
                                            <div className="font-mono text-xs font-bold tracking-wider uppercase text-signal bg-signal/15 px-1 md:px-2 py-0.5 rounded-sm inline-block">
                                                {slotLabel(row.slot)}
                                            </div>
                                            <div className={`font-mono text-xs font-bold tnum mt-1 ${meWin ? 'text-good' : oppWin ? 'text-bad' : 'text-text-mute'}`}>
                                                {meWin ? '+' : oppWin ? '−' : ''}
                                                {Math.abs((row.me?.pts || 0) - (row.opp?.pts || 0)).toFixed(1)}
                                            </div>
                                        </div>
                                        <PlayerCell side="opp" player={row.opp} winning={oppWin} navigate={navigate} leagueId={league?.league_id} />
                                    </div>
                                );
                            })}
                        </div>
                        {benchRows.length > 0 && (
                            <details className="md:hidden border-t border-line">
                                <summary className="flex items-center min-h-12 px-4 text-sm font-semibold cursor-pointer">Bench</summary>
                                {benchRows.map(([mine, theirs], i) => (
                                    <div key={i} className="grid grid-cols-2 gap-6 items-center px-3 py-3 border-t border-line">
                                        {mine ? <PlayerCell side="me" player={mine} navigate={navigate} leagueId={league?.league_id} /> : <span />}
                                        {theirs && <PlayerCell side="opp" player={theirs} navigate={navigate} leagueId={league?.league_id} />}
                                    </div>
                                ))}
                            </details>
                        )}
                    </section>

                    {/* Side rail. On phones the totals repeat the header above, and a
                        recorded win-probability trend moves up before the lineups. */}
                    <aside className="contents lg:block lg:space-y-4 min-w-0">
                        <div className="hidden lg:block"><SectionShell title="Totals">
                            <div className="grid grid-cols-3 gap-3 text-center">
                                <Stat label="Current" value={`${myScore.toFixed(1)} – ${oppScore.toFixed(1)}`} />
                                <Stat label={myProjection.isFinal && oppProjection.isFinal ? "Final" : "Est. final"} value={`${formatProjection(myProjFinal)} – ${formatProjection(oppProjFinal)}`} />
                                <Stat label={marginLabel} value={(marginValue > 0 ? '+' : '') + margin} tone={marginTone} />
                            </div>
                        </SectionShell></div>

                        <div className={probabilityPoints.length > 1 ? 'order-first lg:order-none' : ''}><SectionShell
                            title="Win Probability"
                            sub="Recorded trend"
                        >
                            <WinProbabilityChart
                                points={probabilityPoints}
                                loading={probabilityLoading}
                                unavailable={!!probabilityError}
                                canRecord={!isHistoricalSeason && Number(week) === Number(currentNFLWeek)}
                                complete={[...myProjection.bySlot, ...oppProjection.bySlot].every(p => ['DONE', 'EMPTY'].includes(p.phase))}
                                myRosterId={myRoster?.roster_id}
                                oppRosterId={oppRoster?.roster_id}
                                winProb={winProb}
                                myName={displayTeamName(myUser, myRoster?.roster_id)}
                                oppName={displayTeamName(oppUser, oppRoster?.roster_id)}
                                myHue={myHue}
                                oppHue={oppHue}
                            />
                        </SectionShell></div>
                    </aside>
                </div>
            )}

            {oppMatchup && tab === 'box' && (
                <section className="bg-bg-1 rounded-xl border border-line p-4 md:p-5 shadow-card">
                    <header className="font-display text-md font-semibold text-text mb-3">Box Score</header>
                    <div className="md:hidden">
                        <div className="grid grid-cols-[36px_minmax(0,1fr)_48px_48px] gap-2 pb-2 text-xs text-text-dim text-right"><span className="col-start-3">Proj</span><span>Pts</span></div>
                        {positionRows.map(row => (
                            <div key={row.slotIndex} className="grid grid-cols-[36px_minmax(0,1fr)] gap-2 py-2 border-t border-line">
                                <span className="font-mono text-xs font-bold text-signal pt-0.5">{slotLabel(row.slot)}</span>
                                <div className="space-y-1">
                                    {[[row.me, row.opp], [row.opp, row.me]].map(([p, other], side) => (
                                        <div key={side} className="grid grid-cols-[minmax(0,1fr)_48px_48px] gap-2 text-sm">
                                            <span className={`truncate ${side ? 'text-text-dim' : 'text-text'}`}>{p?.name || 'Empty'}</span>
                                            <span className="tnum text-right text-text-mute">{formatProjection(p?.proj)}</span>
                                            <span className={`tnum text-right font-semibold ${(p?.pts || 0) > (other?.pts || 0) ? 'text-good' : 'text-text'}`}>{(p?.pts || 0).toFixed(1)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="font-mono text-xs uppercase tracking-wider text-text-mute bg-bg-2 text-left">
                                    <th scope="col" className="px-2 py-2">Slot</th>
                                    <th scope="col" className="px-2 py-2">Player</th>
                                    <th scope="col" className="px-2 py-2 text-right">Proj</th>
                                    <th scope="col" className="px-2 py-2 text-right">Pts</th>
                                    <th scope="col" className="px-2 py-2">vs</th>
                                    <th scope="col" className="px-2 py-2">Player</th>
                                    <th scope="col" className="px-2 py-2 text-right">Proj</th>
                                    <th scope="col" className="px-2 py-2 text-right">Pts</th>
                                </tr>
                            </thead>
                            <tbody>
                                {positionRows.map((row) => (
                                    <tr key={row.slotIndex} className="border-b border-line/60 last:border-0">
                                        <td className="px-2 py-2 font-mono text-xs uppercase tracking-wider text-signal">{slotLabel(row.slot)}</td>
                                        <td className="px-2 py-2 text-text truncate">{row.me?.name || '—'}</td>
                                        <td className="px-2 py-2 text-right tnum text-text-mute">
                                            {formatProjection(row.me?.proj)}
                                        </td>
                                        <td className={`px-2 py-2 text-right tnum font-semibold ${(row.me?.pts || 0) > (row.opp?.pts || 0) ? 'text-good' : 'text-text'}`}>
                                            {(row.me?.pts || 0).toFixed(1)}
                                        </td>
                                        <td className="px-2 py-2 font-mono text-xs uppercase text-text-mute">vs</td>
                                        <td className="px-2 py-2 text-text truncate">{row.opp?.name || '—'}</td>
                                        <td className="px-2 py-2 text-right tnum text-text-mute">
                                            {formatProjection(row.opp?.proj)}
                                        </td>
                                        <td className={`px-2 py-2 text-right tnum font-semibold ${(row.opp?.pts || 0) > (row.me?.pts || 0) ? 'text-good' : 'text-text'}`}>
                                            {(row.opp?.pts || 0).toFixed(1)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {oppMatchup && tab === 'history' && (
                <section className="bg-bg-1 rounded-xl border border-line p-5 shadow-card">
                    <header className="font-display text-md font-semibold text-text mb-3">Head-to-Head History</header>
                    {historyLoading && <p role="status" className="text-sm text-text-dim mb-2">Loading last season…</p>}
                    {prevError && <p role="status" className="text-sm text-warn mb-2">Last season’s games could not load.</p>}
                    {allHistory.length === 0 ? !historyLoading && (
                        <p className="font-mono text-xs uppercase tracking-wider text-text-mute">
                            No prior meetings on record yet.
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {allHistory.map((g) => {
                                const meWin = g.me > g.opp;
                                return (
                                    <li key={`${g.season || ''}-${g.week}`} className="grid grid-cols-[80px_1fr_1fr] items-center gap-3 border-b border-line/60 last:border-0 pb-2 last:pb-0">
                                        <span className="font-mono text-xs uppercase tracking-wider text-text-mute tnum">
                                            {g.season || (league?.season || '')} W{g.week}
                                        </span>
                                        <span className={`text-sm tnum text-right ${meWin ? 'text-signal font-bold' : 'text-text-dim'}`}>
                                            {g.me.toFixed(1)}
                                        </span>
                                        <span className={`text-sm tnum ${!meWin ? 'text-signal-2 font-bold' : 'text-text-dim'}`}>
                                            <span className="text-text-mute mr-1">·</span> {g.opp.toFixed(1)}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}
        </section>
    );
};

/* -- presentational helpers -- */
const PairRow = ({ roster, user, score, winning }) => (
    <div className="grid grid-cols-[20px_1fr_auto] gap-2 items-center py-0.5">
        {user?.avatar ? (
            <img src={avatarUrl(user.avatar)} alt="" loading="lazy" className="w-5 h-5 rounded-full ring-1 ring-line shrink-0" />
        ) : (
            <Pip seed={roster?.roster_id} name={displayTeamName(user, roster?.roster_id)} size={20} />
        )}
        <span className={`text-xs truncate ${winning ? 'text-text font-semibold' : 'text-text-dim'}`}>
            {displayTeamName(user, roster?.roster_id)}
        </span>
        <span className={`tnum text-sm font-bold tracking-tight ${winning ? 'text-signal' : 'text-text'}`}>
            {score.toFixed(1)}
        </span>
    </div>
);

const Back = ({ onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1.5 text-text-dim hover:text-signal text-xs font-mono uppercase tracking-wider transition-colors duration-fast"
    >
        <ArrowLeft className="w-3.5 h-3.5" /> Back
    </button>
);

const PlayerCell = ({ side, player, winning, navigate, leagueId }) => {
    if (!player) {
        return <div className={`text-${side === 'me' ? 'right' : 'left'} text-text-mute text-sm italic`}>Empty</div>;
    }
    // Phones give each side about 130px, so the short name gets its own line.
    const [first, ...last] = player.name.split(' ');
    return (
        <button
            type="button"
            onClick={() => navigate(`/league/${leagueId}/player/${player.pid}`)}
            className={`min-w-0 w-full flex flex-wrap md:flex-nowrap items-center gap-2 ${side === 'me' ? 'flex-row-reverse text-right' : 'text-left'} group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-signal rounded-sm`}
        >
            <span className="md:hidden basis-full text-sm font-semibold text-text truncate">{first[0]}. {last.join(' ')}</span>
            <PlayerHeadshot playerId={player.pid} name={player.name} size={32} />
            <div className="min-w-0 flex-1">
            <div className="hidden md:block text-sm font-semibold text-text truncate group-hover:text-signal transition-colors duration-fast">
                {player.name}
            </div>
            <div className={`font-mono text-xs uppercase tracking-wider truncate ${player.live ? 'text-signal-2' : 'text-text-mute'}`}>
                {player.live && '● '}{player.team || '—'} · {player.status}
            </div>
            <div className={`tnum text-lg font-extrabold tracking-tight mt-0.5 ${winning ? 'text-good' : 'text-text'}`}>
                {(player.pts || 0).toFixed(1)}
            </div>
            {Number.isFinite(player.proj) && (
                <div className="font-mono text-xs tnum text-text-mute">
                    Proj <span className="text-text-dim">{formatProjection(player.proj)}</span>
                </div>
            )}
            </div>
        </button>
    );
};

const SectionShell = ({ title, sub, children }) => (
    <section className="bg-bg-1 rounded-xl border border-line p-4 shadow-card">
        <header className="flex items-baseline justify-between mb-3">
            <h3 className="font-display text-md font-semibold text-text">{title}</h3>
            {sub && <span className="font-mono text-xs uppercase tracking-wider text-text-mute">{sub}</span>}
        </header>
        {children}
    </section>
);

const Stat = ({ label, value, tone }) => {
    const t = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-text';
    return (
        <div>
            <div className="font-mono text-xs uppercase tracking-wider text-text-mute font-bold">{label}</div>
            <div className={`tnum font-display text-md font-bold ${t} mt-0.5`}>{value}</div>
        </div>
    );
};

export default MatchupDetail;
