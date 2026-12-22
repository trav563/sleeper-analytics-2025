import { useId, useMemo, useState } from 'react';
import { SectionCard } from '../../../components/ui/SectionCard';
import { SegmentedTabs } from '../../../components/ui/SegmentedTabs';
import { InjuryMethodologyButton } from '../../team/components/InjuryMethodology';
import { useSeasonMatchups } from '../hooks/useSeasonMatchups';
import { useSeasonInjuries } from '../../team/hooks/useSeasonInjuries';
import { useSeasonParticipation } from '../../team/hooks/useSeasonParticipation';
import { useSeasonProjections } from '../../league/hooks/useSeasonProjections';
import { useMarketValues } from '../../tools/hooks/useMarketValues';
import { summarizeInjuryImpact } from '../../../utils/injuryImpact';
import { displayTeamName } from '../../../utils/nflData';
import { Pip } from '../../../components/ui/Pip';

/**
 * Every metric here reads "more is worse", so the order is always worst-first
 * and there is no ascending direction worth offering. Each carries the label its
 * column already used, so the selector and the numbers share one vocabulary.
 */
const METRICS = [
    {
        key: 'burden', label: 'Burden',
        value: row => row.burden,
        text: row => (row.burden ? `${row.burden.toFixed(1)}×` : '—'),
        note: 'ordered by weeks missed weighted by what each player is worth',
    },
    {
        // Ruled Out plus sidelined with nothing on the report, which is what
        // a stay on injured reserve looks like. Short enough to keep every
        // column one width.
        key: 'weeksMissed', label: 'Missed',
        value: row => row.outWeeks + row.sidelinedWeeks,
        text: row => row.outWeeks + row.sidelinedWeeks,
        note: 'ordered by weeks a player was unavailable',
    },
    {
        key: 'players', label: 'Players',
        value: row => row.playersAffected,
        text: row => row.playersAffected,
        note: 'ordered by how many players were hit',
    },
    {
        key: 'points', label: 'Est. pts', short: 'Pts',
        value: row => row.productionLost,
        text: row => (row.productionLost ? `−${row.productionLost.toFixed(1)}` : '—'),
        note: 'ordered by estimated points lost',
    },
    {
        // Each defeat's chance of having gone the other way, added up — the
        // same expected count the team page headlines.
        key: 'losses', label: 'Losses',
        value: row => row.expectedWinsLost,
        text: row => (row.expectedWinsLost ? `${row.expectedWinsLost.toFixed(1)} of ${row.losses}` : '—'),
        note: 'ordered by losses injuries may explain',
    },
];
// The active metric takes the first slot, so the two columns a 375px row can
// fit are always the metric being sorted by and the next one along. One width
// for all five (every label is 52-58px and no value reaches 64px) keeps the row
// the same shape whichever metric leads, so nothing shifts when the sort changes.
const SLOT_WIDTH = 'w-16';
const SLOTS = ['', '', 'hidden sm:block', 'hidden lg:block', 'hidden xl:block'];

const InjuryLuck = ({ league, leagueId, currentWeek, rosters, users, players }) => {
    const { seasonMatchups, loading: matchupsLoading } = useSeasonMatchups(leagueId, currentWeek);
    const { injuriesByWeek, updated, loading, unavailable } = useSeasonInjuries(league?.season);
    const { participationByWeek, leftEarlyByWeek } = useSeasonParticipation(league?.season);
    const { projectedPpg } = useSeasonProjections(league?.season, league?.scoring_settings);
    const { data: marketValues } = useMarketValues(league, rosters?.length);
    const [sort, setSort] = useState('burden');
    const listId = useId();

    const impact = useMemo(() => (injuriesByWeek && rosters?.length && seasonMatchups
        ? summarizeInjuryImpact({
            seasonMatchups, injuriesByWeek, rosters, players, season: league?.season, marketValues,
            participationByWeek, leftEarlyByWeek, rosterPositions: league?.roster_positions, projectedPpg,
        })
        : null), [injuriesByWeek, rosters, seasonMatchups, players, league?.season, marketValues,
        participationByWeek, leftEarlyByWeek, league?.roster_positions, projectedPpg]);

    const rows = useMemo(() => {
        if (!impact) return [];
        // Raw FantasyCalc sums mean nothing on screen, so the burden is shown
        // against the league median: 2.0x is twice the typical team's.
        const mid = impact.medianValueWeighted;
        return impact.ranked.map(entry => {
            const roster = rosters.find(r => r.roster_id === entry.rosterId);
            const owner = users?.find(u => u.user_id === roster?.owner_id);
            return {
                ...entry,
                name: displayTeamName(owner, entry.rosterId),
                ownerId: owner?.user_id,
                burden: mid > 0 ? entry.valueWeightedOutWeeks / mid : null,
            };
        });
    }, [impact, rosters, users]);

    if (unavailable || (!loading && !matchupsLoading && !rows.length)) return null;
    if (loading || matchupsLoading) {
        return (
            <SectionCard eyebrow="Availability" title="Injury luck across the league">
                <p className="font-mono text-2xs uppercase tracking-wider text-text-mute">Loading the injury report…</p>
            </SectionCard>
        );
    }

    // Burden needs market values. Without them every row would read "—", so it
    // is not offered and weeks out takes over as the order.
    const sortable = impact?.valuesKnown ? METRICS : METRICS.filter(m => m.key !== 'burden');
    const metric = sortable.find(m => m.key === sort) || sortable[0];
    // Every column still renders; only which one leads changes.
    const columns = [metric, ...METRICS.filter(m => m.key !== metric.key)];
    const sorted = [...rows].sort((a, b) => (metric.value(b) ?? -1) - (metric.value(a) ?? -1)
        || (b.burden ?? 0) - (a.burden ?? 0)
        || a.rosterId - b.rosterId);
    const worst = metric.value(sorted[0]) || 0;

    const stamp = updated ? new Date(updated) : null;
    const asOf = stamp && !Number.isNaN(stamp.valueOf())
        ? stamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <SectionCard eyebrow="Availability" title="Injury luck across the league" action={<InjuryMethodologyButton />}>
            <p className="font-mono text-2xs text-text-mute uppercase tracking-wider -mt-2 mb-3">
                Official NFL injury report via nflverse{asOf ? ` · updated ${asOf}` : ''} · {metric.note}
                {impact?.valuesKnown ? '' : ' · market values unavailable, so burden cannot be shown'}
            </p>

            <SegmentedTabs
                tabs={sortable.map(m => ({
                    value: m.key,
                    // Five full labels overflow a 375px bar, and the selected one
                    // ends up clipped at the edge. The column label under each
                    // number still spells the metric out on the same screen.
                    label: m.short
                        ? <><span className="sm:hidden">{m.short}</span><span className="hidden sm:inline">{m.label}</span></>
                        : m.label,
                }))}
                value={metric.key}
                onChange={setSort}
                label="Sort by"
                panelId={listId}
                className="mb-3 sm:max-w-xl"
            />

            <ol id={listId} className="divide-y divide-line">
                {sorted.map((row, i) => (
                    <li key={row.rosterId} className="flex items-center gap-3 py-2 min-h-11">
                        <span className="tnum font-mono text-2xs text-text-mute w-5 shrink-0 text-right">{i + 1}</span>
                        <Pip seed={row.ownerId ?? row.rosterId} name={row.name} size={24} />
                        <div className="min-w-0 flex-1">
                            <div className="text-sm text-text truncate">{row.name}</div>
                            <div className="h-1.5 rounded-full bg-bg-3 mt-1 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-bad"
                                    style={{ width: worst ? `${((metric.value(row) ?? 0) / worst) * 100}%` : 0 }}
                                />
                            </div>
                        </div>
                        {columns.map((column, slot) => (
                            <div key={column.key} className={`shrink-0 text-right ${SLOT_WIDTH} ${SLOTS[slot]}`}>
                                <div className={`tnum text-sm ${slot === 0 ? 'font-semibold text-text' : 'text-text-dim'}`}>
                                    {column.text(row)}
                                </div>
                                <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">{column.label}</div>
                            </div>
                        ))}
                    </li>
                ))}
            </ol>
            <p className="text-2xs text-text-dim mt-3">
                Burden weights every week a player was unavailable by what that player is worth, against the league
                median — so one week without a star outweighs three without a bench player. Weeks missed and players
                are exact counts. Estimated points and the losses injuries may explain are modelled from each
                player's own healthy games and his preseason projection, which is why burden sets the default order.
                The losses figure is an expected count, so 1.4 of 4 means the absences were worth about one and a
                half wins across four defeats, not that one and a half games were lost outright.
                See how this works.
            </p>
        </SectionCard>
    );
};

export default InjuryLuck;
