import { useCompletedPlayerStats } from '../../stats/hooks/useCompletedPlayerStats';
import { lastCompletedWeek } from '../../../utils/seasonState';
import { usePowerRankings } from '../../analytics/hooks/usePowerRankings';
import { useMemo, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { displayTeamName, avatarUrl, getByeMap } from '../../../utils/nflData';
import { slotLabel } from '../../../utils/slotLabel';
import { Pip } from '../../../components/ui/Pip';
import { PlayerHeadshot } from '../../../components/ui/PlayerHeadshot';
import { useGameLiveDetails } from '../../dashboard/hooks/useGameLiveDetails';
import { useWeekProjections } from '../hooks/useWeekProjections';
import { deriveCurrentWeek } from '../../../utils/seasonState';

const POSITION_GROUPS = ['QB', 'RB', 'WR', 'TE'];
const ROSTER_HUE = (rosterId) => (Number(rosterId) * 47) % 360;

// Absolute PPG thresholds for the Positional Strength bars. Mirror the same
// tiers used in the AI prompt's player evaluation guide. Numbers are PPG
// in PPR scoring; map to a 0-100 score via piecewise linear interpolation:
//   0 → 0%, thin → 25%, average → 50%, good → 75%, elite → 100%, capped.
const POSITION_TIERS = {
    QB:  { thin: 10, average: 14, good: 18, elite: 22 },
    RB:  { thin:  7, average: 11, good: 15, elite: 19 },
    WR:  { thin:  7, average: 11, good: 15, elite: 19 },
    TE:  { thin:  5, average:  8, good: 12, elite: 16 },
    K:   { thin:  5, average:  7, good:  9, elite: 11 },
    DEF: { thin:  5, average:  7, good:  9, elite: 11 },
};
const scorePosition = (pos, ppg) => {
    if (ppg <= 0) return 0;
    const t = POSITION_TIERS[pos];
    if (!t) return 0;
    if (ppg >= t.elite) return 100;
    if (ppg >= t.good)    return 75 + ((ppg - t.good)    / (t.elite - t.good))    * 25;
    if (ppg >= t.average) return 50 + ((ppg - t.average) / (t.good  - t.average)) * 25;
    if (ppg >= t.thin)    return 25 + ((ppg - t.thin)    / (t.average - t.thin))  * 25;
    return (ppg / t.thin) * 25;
};
const labelForScore = (score) => {
    if (score >= 90) return 'Elite';
    if (score >= 65) return 'Good';
    if (score >= 40) return 'Average';
    if (score > 0)   return 'Thin';
    return '—';
};

const RosterDetail = ({ league, rosters, users, players, state, roster, currentWeekMatchups, seasonMatchups, showBack = true, showRoster = true, showOutlook = true, belowHero = null }) => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const highlightedPlayer = searchParams.get('player');
    const rosterRoot = useRef(null);
    useEffect(() => {
        if (!highlightedPlayer) return;
        const row = Array.from(rosterRoot.current?.querySelectorAll('[data-player-id]') || []).find(el => el.dataset.playerId === highlightedPlayer);
        if (row) { row.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); row.focus({ preventScroll: true }); }
    }, [highlightedPlayer, roster, players]);
    const week = deriveCurrentWeek(league, state);
    const { logs } = useCompletedPlayerStats(league?.season, lastCompletedWeek(league, state), league?.scoring_settings);
    const { rankings, ranked } = usePowerRankings(seasonMatchups, rosters, users, league);
    const owner = users?.find((u) => u.user_id === roster?.owner_id);
    const coOwners = (roster?.co_owners || [])
        .map((id) => users?.find((u) => u.user_id === id))
        .filter(Boolean);
    const hue = ROSTER_HUE(roster?.roster_id);

    const { details: liveDetails } = useGameLiveDetails(week, league?.season);
    const gameStatuses = useMemo(() => {
        const map = {};
        Object.entries(liveDetails || {}).forEach(([abbr, d]) => {
            map[abbr] = d.statusName;
        });
        return map;
    }, [liveDetails]);

    /* This week's matchup for live points + projection. */
    const myMatchup = useMemo(() => {
        if (!Array.isArray(currentWeekMatchups) || !roster) return null;
        return currentWeekMatchups.find((m) => m.roster_id === roster.roster_id) || null;
    }, [currentWeekMatchups, roster]);

    /* Per-player season totals for SZN avg + projections. */
    const playerSeason = useMemo(() => Object.fromEntries(Object.entries(logs).map(([id, games]) => [id, {
        sum: games.reduce((n, game) => n + game.points, 0), n: games.length, weeks: games.length,
    }])), [logs]);

    /* Group players: starters / bench / taxi / IR. */
    const grouped = useMemo(() => {
        if (!roster) return { starters: [], bench: [], taxi: [], ir: [] };
        const starters = roster.starters || [];
        const taxi = roster.taxi || [];
        const ir = roster.reserve || [];
        const all = roster.players || [];
        const slotLabels = league?.roster_positions || [];

        const seen = new Set();
        const starterPlayers = starters.map((pid, i) => {
            const slot = slotLabels[i] || '?';
            seen.add(pid);
            const player = pid && pid !== '0' ? players?.[pid] : null;
            return { slot, pid, player };
        });
        const taxiPlayers = taxi.map((pid) => {
            seen.add(pid);
            return { slot: 'TAXI', pid, player: players?.[pid] };
        });
        const irPlayers = ir.map((pid) => {
            seen.add(pid);
            return { slot: 'IR', pid, player: players?.[pid] };
        });
        const benchPlayers = all
            .filter((pid) => !seen.has(pid))
            .map((pid) => ({ slot: players?.[pid]?.position || 'BN', pid, player: players?.[pid] }));

        return {
            starters: starterPlayers,
            bench: benchPlayers,
            taxi: taxiPlayers,
            ir: irPlayers,
        };
    }, [roster, players, league?.roster_positions]);

    /* Real weekly projections scored with this league's settings. */
    const { projectionFor: projFor } = useWeekProjections(league?.season, week, league?.scoring_settings);

    /* Positional strength: avg per-game points by position group, scored
       against absolute PPG thresholds (the same tiers the AI prompt uses).
       Result is consistent across leagues: "Elite" really means elite. */
    const { rows: positionalStrength, projected: strengthIsProjected } = useMemo(() => {
        const empty = { rows: [], projected: false };
        if (!roster || !players) return empty;

        const totals = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
        const counts = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
        Object.entries(seasonMatchups || {}).forEach(([week, ms]) => {
            if (!Array.isArray(ms)) return;
            const m = ms.find((x) => x.roster_id === roster.roster_id);
            if (!m) return;
            (m.starters || []).forEach((pid, i) => {
                if (!pid || pid === '0') return;
                const p = players?.[pid];
                if (!p?.position || !POSITION_GROUPS.includes(p.position)) return;
                const pts = m.starters_points?.[i] || 0;
                if (logs[pid]?.some(g => g.week === Number(week))) {
                    totals[p.position] += pts;
                    counts[p.position] += 1;
                }
            });
        });

        // No games played yet — grade the same way, but from this week's
        // league-scored projections so the panel says something useful in the
        // preseason instead of six empty bars.
        const projected = POSITION_GROUPS.every((pos) => counts[pos] === 0);
        if (projected) {
            (roster.starters || []).forEach((pid) => {
                if (!pid || pid === '0') return;
                const p = players?.[pid];
                if (!p?.position || !POSITION_GROUPS.includes(p.position)) return;
                const pts = projFor?.(pid) || 0;
                if (pts > 0) {
                    totals[p.position] += pts;
                    counts[p.position] += 1;
                }
            });
        }

        const rows = POSITION_GROUPS.map((pos) => {
            const ppg = counts[pos] > 0 ? totals[pos] / counts[pos] : 0;
            const pct = Math.round(scorePosition(pos, ppg));
            return { pos, pct, label: labelForScore(pct), ppg };
        });
        return { rows, projected };
    }, [seasonMatchups, players, roster, projFor, logs]);


    /* Season-aware bye map (generated from nflverse; see npm run update-byes). */
    const byeMap = useMemo(() => getByeMap(league?.season), [league?.season]);

    /* Upcoming byes for this team. */
    const upcomingByes = useMemo(() => {
        if (!roster) return [];
        const teamPlayers = (roster.players || [])
            .map((pid) => players?.[pid])
            .filter((p) => p?.team);
        const byWeek = {};
        Object.entries(byeMap).forEach(([wk, teams]) => {
            const wkNum = Number(wk);
            if (wkNum < week) return;
            teams.forEach((teamAbbr) => {
                const matched = teamPlayers.filter((p) => p.team === teamAbbr);
                if (matched.length === 0) return;
                if (!byWeek[wkNum]) byWeek[wkNum] = [];
                byWeek[wkNum].push({ team: teamAbbr, players: matched });
            });
        });
        return Object.entries(byWeek)
            .map(([wk, entries]) => ({
                week: Number(wk),
                entries,
            }))
            .sort((a, b) => a.week - b.week)
            .slice(0, 3);
    }, [roster, players, week, byeMap]);

    // (AI Roster Analysis removed — covered by the dashboard's "Rate My Roster" card.)

    /* Hero-strip stats. */
    const ranking = rankings.find(r => r.rosterId === roster?.roster_id);
    const pf = (ranking?.pf || 0).toFixed(1);
    const myRank = ranked ? ranking?.currentRank : null;

    if (!roster) {
        return (
            <section className="space-y-3">
                <Back onClick={() => navigate(-1)} />
                <div className="bg-bg-1 rounded-xl border border-line p-8 shadow-card text-center">
                    <p className="font-display text-lg font-semibold text-text">Team not found</p>
                    <p className="text-sm text-text-dim mt-1">No roster matches that ID in this league.</p>
                </div>
            </section>
        );
    }

    return (
        <section ref={rosterRoot} className="space-y-4 md:space-y-5 md:pb-12">
            <div className={showBack ? '' : 'hidden md:block'}><Back onClick={() => navigate(-1)} /></div>

            {/* Team hero */}
            <header
                className={`rounded-xl border border-line p-4 md:p-6 shadow-card flex flex-col md:flex-row md:items-end md:justify-between gap-5 ${showBack ? '' : 'max-md:!mt-0'}`}
                style={{
                    background: `radial-gradient(circle at 0% 0%, oklch(62% 0.18 ${hue} / 0.25), transparent 55%), var(--bg-1)`,
                }}
            >
                <div className="flex items-center gap-4 min-w-0">
                    {owner?.avatar ? (
                        <img src={avatarUrl(owner.avatar)} alt="" className="w-14 h-14 md:w-16 md:h-16 rounded-full ring-2 ring-signal shrink-0" />
                    ) : (
                        <Pip seed={roster.roster_id} name={displayTeamName(owner, roster.roster_id)} size={56} ring />
                    )}
                    <div className="min-w-0">
                        <div className="font-mono text-2xs uppercase tracking-wider text-text-mute">
                            {owner && `@${owner.username || owner.display_name}`}
                            {coOwners.length > 0 && (
                                <span className="text-text-dim"> · w/ {coOwners.map((u) => u?.display_name || u?.username).filter(Boolean).join(', ')}</span>
                            )}
                        </div>
                        <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-snug text-text truncate">
                            {displayTeamName(owner, roster.roster_id)}
                        </h1>
                        <div className="flex flex-wrap gap-3 mt-2 font-mono text-2xs uppercase tracking-wider text-text-dim">
                            <span><span className="tnum text-text">{ranking ? ranking.record : '—'}</span> Record · through W{ranking?.throughWeek ?? 0}</span>
                            {myRank != null && <span><span className="tnum text-signal">#{myRank}</span> Rank</span>}
                            <span><span className="tnum text-text">{pf}</span> PF</span>
                        </div>
                    </div>
                </div>

                {/* Desktop: 5 StatCells right-aligned (record/rank/PF/playoff/streak) */}
                <div className="hidden md:grid grid-cols-3 lg:grid-cols-5 gap-4">
                    <HeroStat label={`Record · through W${ranking?.throughWeek ?? 0}`} value={ranking?.record ?? '—'} />
                    <HeroStat label="Power rank" value={myRank != null ? `#${myRank}` : '—'} tone={myRank === 1 ? 'signal' : 'text'} />
                    <HeroStat label="PF" value={pf} />
                    <HeroStat label="Playoff" value="—" />
                    <HeroStat label="Streak" value="—" />
                </div>
            </header>

            {belowHero}

            {/* Two-col body */}
            {(showRoster || showOutlook) && <div className="grid lg:grid-cols-[1.3fr_1fr] gap-4">
                {/* Roster table */}
                {showRoster && <section className="bg-bg-1 rounded-xl border border-line shadow-card overflow-hidden">
                    <header className="flex items-center justify-between px-4 py-3 border-b border-line">
                        <h3 className="font-display text-md font-semibold text-text">
                            Roster · Week <span className="tnum">{week}</span>
                        </h3>
                        <span className="font-mono text-2xs uppercase tracking-wider text-text-mute">
                            <span className="tnum">{(roster.players || []).length}</span> rostered
                        </span>
                    </header>

                    <RosterTable
                        title="Starters"
                        rows={grouped.starters}
                        playerSeason={playerSeason}
                        projFor={projFor}
                            highlightedPlayer={highlightedPlayer}
                        myMatchup={myMatchup}
                        gameStatuses={gameStatuses}
                        navigate={navigate}
                        leagueId={league?.league_id}
                        byeMap={byeMap}
                        showLive
                    />

                    {grouped.bench.length > 0 && (
                        <RosterTable
                            title="Bench"
                            rows={grouped.bench}
                            playerSeason={playerSeason}
                            projFor={projFor}
                            highlightedPlayer={highlightedPlayer}
                            myMatchup={myMatchup}
                            gameStatuses={gameStatuses}
                            navigate={navigate}
                            leagueId={league?.league_id}
                            byeMap={byeMap}
                        />
                    )}

                    {grouped.taxi.length > 0 && (
                        <RosterTable
                            title="Taxi"
                            rows={grouped.taxi}
                            playerSeason={playerSeason}
                            projFor={projFor}
                            highlightedPlayer={highlightedPlayer}
                            navigate={navigate}
                            leagueId={league?.league_id}
                            byeMap={byeMap}
                        />
                    )}

                    {grouped.ir.length > 0 && (
                        <RosterTable
                            title="IR"
                            rows={grouped.ir}
                            playerSeason={playerSeason}
                            projFor={projFor}
                            highlightedPlayer={highlightedPlayer}
                            navigate={navigate}
                            leagueId={league?.league_id}
                            byeMap={byeMap}
                        />
                    )}
                </section>}

                {/* Right rail */}
                {showOutlook && <aside className="space-y-4 min-w-0">
                    <SectionShell title="Positional Strength">
                        {strengthIsProjected && (
                            <p className="font-mono text-2xs uppercase tracking-wider text-signal mb-2">
                                Projected · no games played yet
                            </p>
                        )}
                        <details className="mb-3 group">
                            <summary className="cursor-pointer font-mono text-2xs uppercase tracking-wider text-text-dim hover:text-signal transition-colors duration-fast list-none inline-flex items-center gap-1 select-none">
                                <span className="group-open:rotate-90 transition-transform duration-fast inline-block">›</span>
                                How is this scored?
                            </summary>
                            <div className="mt-2 p-3 rounded-md bg-bg-2 border border-line text-xs text-text-dim leading-relaxed space-y-1.5">
                                <p>Each position is scored 0–100 against absolute PPG thresholds (PPR scoring), independent of how the rest of the league performs.</p>
                                {strengthIsProjected && (
                                    <p>Before any games are played this uses each starter's projected points for the upcoming week, scored with your league's settings.</p>
                                )}
                                <ul className="space-y-0.5 mt-1 font-mono text-2xs">
                                    <li>QB · Elite ≥ 22 · Good ≥ 18 · Avg ≥ 14 · Thin ≥ 10</li>
                                    <li>RB / WR · Elite ≥ 19 · Good ≥ 15 · Avg ≥ 11 · Thin ≥ 7</li>
                                    <li>TE · Elite ≥ 16 · Good ≥ 12 · Avg ≥ 8 · Thin ≥ 5</li>
                                    <li>K / DEF · Elite ≥ 11 · Good ≥ 9 · Avg ≥ 7 · Thin ≥ 5</li>
                                </ul>
                            </div>
                        </details>
                        {positionalStrength.length === 0 ? (
                            <p className="font-mono text-2xs uppercase tracking-wider text-text-mute">
                                Need at least one week of scoring to compute.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {positionalStrength.map((p) => (
                                    <li key={p.pos} className="grid grid-cols-[36px_1fr_auto] gap-3 items-center">
                                        <span className="font-mono text-xs uppercase tracking-wider text-text-dim font-bold">{p.pos}</span>
                                        <div className="h-1.5 rounded-full bg-bg-3 overflow-hidden">
                                            <div
                                                className="h-full"
                                                style={{
                                                    width: `${p.pct}%`,
                                                    background: p.pct >= 65
                                                        ? 'var(--good)'
                                                        : p.pct >= 40
                                                            ? 'var(--signal)'
                                                            : p.pct > 0 ? 'var(--bad)' : 'transparent',
                                                }}
                                            />
                                        </div>
                                        <span className="font-mono text-2xs uppercase tracking-wider text-text-dim">
                                            <span className="tnum text-text font-bold">{p.pct}</span> · {p.label}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionShell>

                    <SectionShell title="Upcoming Byes">
                        {upcomingByes.length === 0 ? (
                            <p className="font-mono text-2xs uppercase tracking-wider text-text-mute">
                                No upcoming byes affect this roster.
                            </p>
                        ) : (
                            <ul className="space-y-2">
                                {upcomingByes.map((b) => (
                                    <li key={b.week} className="grid grid-cols-[44px_1fr] gap-3 items-start py-1 border-b border-line/60 last:border-0">
                                        <span className={`font-mono text-2xs uppercase tracking-wider tnum font-bold ${b.week - week <= 1 ? 'text-bad' : 'text-text-dim'}`}>
                                            Wk {b.week}
                                        </span>
                                        <div className="text-xs text-text-dim">
                                            {b.entries.flatMap((e) => e.players.map((p) => p.last_name)).join(', ')}
                                            <div className="font-mono text-2xs uppercase tracking-wider text-text-mute mt-0.5">
                                                {b.entries.map((e) => e.team).join(' · ')}
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionShell>
                </aside>}
            </div>}
        </section>
    );
};

/* ---------- helpers ---------- */
const Back = ({ onClick }) => (
    <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1.5 text-text-dim hover:text-signal text-xs font-mono uppercase tracking-wider transition-colors duration-fast"
    >
        <ArrowLeft className="w-3.5 h-3.5" /> Back
    </button>
);

const HeroStat = ({ label, value, tone = 'text' }) => {
    const toneClass = tone === 'signal' ? 'text-signal' : 'text-text';
    return (
        <div className="text-center">
            <div className="font-mono text-2xs uppercase tracking-wider text-text-mute font-bold">{label}</div>
            <div className={`font-display tnum text-xl md:text-2xl font-extrabold tracking-tight mt-0.5 ${toneClass}`}>
                {value}
            </div>
        </div>
    );
};

const SectionShell = ({ title, eyebrow, action, children }) => (
    <section className="bg-bg-1 rounded-xl border border-line p-4 shadow-card">
        <header className="flex items-center justify-between mb-3 gap-2">
            <div className="flex items-center gap-2 min-w-0">
                {eyebrow && (
                    <span
                        className="font-mono text-2xs font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-sm text-ink shrink-0"
                        style={{ background: 'linear-gradient(90deg, var(--signal), var(--signal-2))' }}
                    >
                        {eyebrow}
                    </span>
                )}
                <h3 className="font-display text-md font-semibold text-text truncate">{title}</h3>
            </div>
            {action}
        </header>
        {children}
    </section>
);

const RosterTable = ({ title, rows, playerSeason, myMatchup, gameStatuses, navigate, leagueId, byeMap, projFor, highlightedPlayer, showLive = false }) => (
    <div>
        <div className="font-mono text-2xs uppercase tracking-wider text-text-mute font-bold px-4 pt-3 pb-1.5 bg-bg-2/40 flex items-center justify-between gap-2">
            <span>{title}</span>
            {/* Label the numeric columns — they were four unlabeled figures. */}
            <span className="hidden md:grid grid-cols-[60px_60px_60px_44px] gap-2 font-normal text-right">
                <span>{showLive ? 'Live' : ''}</span>
                <span>Proj</span>
                <span>Szn</span>
                <span>Bye</span>
            </span>
        </div>
        {rows.map((row, i) => {
            const player = row.player;
            const livePts = showLive && player ? (myMatchup?.players_points?.[row.pid] ?? 0) : null;
            const seasonInfo = player ? playerSeason[row.pid] : null;
            const seasonAvg = seasonInfo && seasonInfo.n > 0 ? seasonInfo.sum / seasonInfo.n : null;
            // Missing forecasts stay unavailable; season average is its own column.
            const proj = projFor?.(row.pid) ?? null;
            const status = player?.team ? gameStatuses?.[player.team] : null;
            const isLive = status === 'STATUS_IN_PROGRESS' || status === 'STATUS_HALFTIME';

            if (!row.pid || row.pid === '0') {
                return (
                    <div
                        key={`empty-${row.slot}-${i}`}
                        className="grid grid-cols-[44px_28px_minmax(0,1fr)_auto] md:grid-cols-[46px_28px_1fr_60px_60px_60px_44px] gap-2 items-center px-4 py-2.5 border-b border-line/60 last:border-0"
                    >
                        <span className="font-mono text-2xs font-bold uppercase tracking-wider text-text-mute bg-bg-2 px-1 md:px-2 py-0.5 rounded-sm text-center">
                            {slotLabel(row.slot)}
                        </span>
                        <span className="text-sm text-text-mute italic md:col-span-6">Empty slot</span>
                    </div>
                );
            }
            if (!player) return null;

            return (
                <button
                    key={row.pid}
                    data-player-id={row.pid}
                    aria-current={highlightedPlayer === row.pid ? "true" : undefined}
                    type="button"
                    onClick={() => navigate(`/league/${leagueId}/player/${row.pid}`)}
                    className={`w-full grid grid-cols-[44px_28px_minmax(0,1fr)_auto] md:grid-cols-[46px_28px_1fr_60px_60px_60px_44px] gap-2 md:gap-3 items-center px-4 py-2.5 text-left border-b border-line/60 last:border-0 hover:bg-bg-2/60 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-signal ${
                        highlightedPlayer === row.pid ? 'bg-signal/10 ring-1 ring-inset ring-signal' : isLive ? 'bg-gradient-to-r from-signal-2/[0.08] to-transparent' : ''
                    }`}
                >
                    <span className={`font-mono text-2xs font-bold uppercase tracking-wider px-1 md:px-2 py-0.5 rounded-sm text-center ${
                        isLive ? 'text-signal bg-signal/15' : 'text-text-dim bg-bg-2'
                    }`}>
                        {slotLabel(row.slot)}
                    </span>
                    <span>
                        <PlayerHeadshot playerId={row.pid} name={player.last_name} size={28} />
                    </span>
                    <div className="min-w-0">
                        <div className="text-sm font-semibold text-text truncate">
                            {player.first_name?.[0]}. {player.last_name}
                        </div>
                        <div className={`font-mono text-2xs uppercase tracking-wider mt-0.5 ${isLive ? 'text-signal-2' : 'text-text-mute'}`}>
                            {isLive && '● '}{player.team || 'FA'} · {player.position}{player.age ? <span className="hidden md:inline"> · {player.age}yo</span> : null}
                            {player.injury_status && <span className="text-bad ml-1.5">{player.injury_status}</span>}
                        </div>
                    </div>
                    <div className="md:hidden tnum text-right">
                        {showLive && <div className={`text-base font-bold leading-tight ${(livePts || 0) > 0 ? 'text-text' : 'text-text-mute'}`}>{livePts.toFixed(1)}</div>}
                        <div className="text-xs text-text-dim">{proj != null ? `${proj.toFixed(1)} proj` : 'No proj'}</div>
                    </div>
                    <div className={`hidden md:block tnum text-sm font-bold text-right ${(livePts || 0) > 0 ? 'text-text' : 'text-text-mute'}`}>
                        {showLive ? (livePts != null ? livePts.toFixed(1) : '—') : '—'}
                    </div>
                    <div className="hidden md:block tnum text-xs text-text-dim text-right">
                        {proj != null ? proj.toFixed(1) : '—'}
                    </div>
                    <div className="hidden md:block tnum text-xs text-text-dim text-right">
                        {seasonAvg != null ? seasonAvg.toFixed(1) : '—'}
                    </div>
                    <div className="hidden md:block font-mono text-2xs uppercase tracking-wider text-text-mute text-right">
                        {byeWeekFor(player.team, byeMap) ? `W${byeWeekFor(player.team, byeMap)}` : '—'}
                    </div>
                </button>
            );
        })}
    </div>
);

/* Reverse-lookup: given a team abbr and a season bye map, what week is the bye? */
const byeWeekFor = (team, byeMap) => {
    if (!team || !byeMap) return null;
    for (const [wk, teams] of Object.entries(byeMap)) {
        if (teams.includes(team)) return Number(wk);
    }
    return null;
};

export default RosterDetail;
