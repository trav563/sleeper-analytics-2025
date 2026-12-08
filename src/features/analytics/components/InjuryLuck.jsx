import { useMemo } from 'react';
import { SectionCard } from '../../../components/ui/SectionCard';
import { InjuryMethodologyButton } from '../../team/components/InjuryMethodology';
import { useSeasonMatchups } from '../hooks/useSeasonMatchups';
import { useSeasonInjuries } from '../../team/hooks/useSeasonInjuries';
import { useMarketValues } from '../../tools/hooks/useMarketValues';
import { summarizeInjuryImpact } from '../../../utils/injuryImpact';
import { displayTeamName } from '../../../utils/nflData';
import { Pip } from '../../../components/ui/Pip';


const InjuryLuck = ({ league, leagueId, currentWeek, rosters, users, players }) => {
    const { seasonMatchups, loading: matchupsLoading } = useSeasonMatchups(leagueId, currentWeek);
    const { injuriesByWeek, updated, loading, unavailable } = useSeasonInjuries(league?.season);
    const { data: marketValues } = useMarketValues(league, rosters?.length);

    const impact = useMemo(() => (injuriesByWeek && rosters?.length && seasonMatchups
        ? summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: league?.season, marketValues })
        : null), [injuriesByWeek, rosters, seasonMatchups, players, league?.season, marketValues]);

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
                name: displayTeamName(owner),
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

    const worst = rows[0]?.burden || 0;
    const stamp = updated ? new Date(updated) : null;
    const asOf = stamp && !Number.isNaN(stamp.valueOf())
        ? stamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <SectionCard eyebrow="Availability" title="Injury luck across the league" action={<InjuryMethodologyButton />}>
            <p className="font-mono text-2xs text-text-mute uppercase tracking-wider -mt-2 mb-3">
                Official NFL injury report via nflverse{asOf ? ` · updated ${asOf}` : ''}
                {impact?.valuesKnown
                    ? ' · ranked by weeks out weighted by what each player is worth'
                    : ' · market values unavailable, so ranked by weeks out alone'}
            </p>

            <ol className="divide-y divide-line">
                {rows.map(row => (
                    <li key={row.rosterId} className="flex items-center gap-3 py-2 min-h-11">
                        <span className="tnum font-mono text-2xs text-text-mute w-5 shrink-0 text-right">{row.rank}</span>
                        <Pip seed={row.ownerId ?? row.rosterId} name={row.name} size={24} />
                        <div className="min-w-0 flex-1">
                            <div className="text-sm text-text truncate">{row.name}</div>
                            <div className="h-1.5 rounded-full bg-bg-3 mt-1 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-bad"
                                    style={{ width: worst ? `${((row.burden ?? 0) / worst) * 100}%` : 0 }}
                                />
                            </div>
                        </div>
                        <div className="shrink-0 w-16 text-right">
                            <div className="tnum text-sm font-semibold text-text">{row.burden ? `${row.burden.toFixed(1)}×` : '—'}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">burden</div>
                        </div>
                        <div className="shrink-0 w-14 text-right">
                            <div className="tnum text-sm text-text-dim">{row.outWeeks}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">wks out</div>
                        </div>
                        <div className="shrink-0 w-14 text-right hidden sm:block">
                            <div className="tnum text-sm text-text-dim">{row.playersAffected}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">players</div>
                        </div>
                        <div className="shrink-0 w-20 text-right hidden lg:block">
                            <div className="tnum text-sm text-text-dim">{row.productionLost ? `−${row.productionLost.toFixed(1)}` : '—'}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">est. pts</div>
                        </div>
                    </li>
                ))}
            </ol>
            <p className="text-2xs text-text-dim mt-3">
                Burden weights every week a player was ruled out by what that player is worth, against the league
                median — so one week without a star outweighs three without a bench player. Weeks out and players
                are exact counts; estimated points are modelled, and cover less of some rosters than others, which
                is why they do not set the order. See how this works.
            </p>
        </SectionCard>
    );
};

export default InjuryLuck;
