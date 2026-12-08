import { useMemo } from 'react';
import { SectionCard } from '../../../components/ui/SectionCard';
import { InjuryMethodologyButton } from '../../team/components/InjuryMethodology';
import { useSeasonMatchups } from '../hooks/useSeasonMatchups';
import { useSeasonInjuries } from '../../team/hooks/useSeasonInjuries';
import { useMarketValues } from '../../tools/hooks/useMarketValues';
import { summarizeInjuryImpact } from '../../../utils/injuryImpact';
import { displayTeamName } from '../../../utils/nflData';
import { Pip } from '../../../components/ui/Pip';

/** Raw FantasyCalc values mean nothing on screen, so quality of the players
 * lost is shown against the league median rather than as a points figure. */
function qualityIndex(ranked) {
    const weighted = ranked.map(r => r.valueWeightedOutWeeks).sort((a, b) => a - b);
    if (!weighted.length) return null;
    const mid = weighted.length % 2
        ? weighted[(weighted.length - 1) / 2]
        : (weighted[weighted.length / 2 - 1] + weighted[weighted.length / 2]) / 2;
    return mid > 0 ? value => value / mid : null;
}

const InjuryLuck = ({ league, leagueId, currentWeek, rosters, users, players }) => {
    const { seasonMatchups, loading: matchupsLoading } = useSeasonMatchups(leagueId, currentWeek);
    const { injuriesByWeek, updated, loading, unavailable } = useSeasonInjuries(league?.season);
    const { data: marketValues } = useMarketValues(league, rosters?.length);

    const impact = useMemo(() => (injuriesByWeek && rosters?.length && seasonMatchups
        ? summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: league?.season, marketValues })
        : null), [injuriesByWeek, rosters, seasonMatchups, players, league?.season, marketValues]);

    const rows = useMemo(() => {
        if (!impact) return [];
        const quality = qualityIndex(impact.ranked);
        return impact.ranked.map(entry => {
            const roster = rosters.find(r => r.roster_id === entry.rosterId);
            const owner = users?.find(u => u.user_id === roster?.owner_id);
            return {
                ...entry,
                name: displayTeamName(owner),
                ownerId: owner?.user_id,
                quality: quality ? quality(entry.valueWeightedOutWeeks) : null,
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

    const worst = rows[0]?.outWeeks || 0;
    const stamp = updated ? new Date(updated) : null;
    const asOf = stamp && !Number.isNaN(stamp.valueOf())
        ? stamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <SectionCard eyebrow="Availability" title="Injury luck across the league" action={<InjuryMethodologyButton />}>
            <p className="font-mono text-2xs text-text-mute uppercase tracking-wider -mt-2 mb-3">
                Official NFL injury report via nflverse{asOf ? ` · updated ${asOf}` : ''} · ranked by weeks a rostered player was ruled out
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
                                    style={{ width: worst ? `${(row.outWeeks / worst) * 100}%` : 0 }}
                                />
                            </div>
                        </div>
                        <div className="shrink-0 text-right">
                            <div className="tnum text-sm font-semibold text-text">{row.outWeeks}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">wks out</div>
                        </div>
                        <div className="shrink-0 w-14 text-right hidden sm:block">
                            <div className="tnum text-sm text-text-dim">{row.playersAffected}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">players</div>
                        </div>
                        <div className="shrink-0 w-16 text-right hidden md:block">
                            <div className="tnum text-sm text-text-dim">{row.quality ? `${row.quality.toFixed(1)}×` : '—'}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">quality</div>
                        </div>
                        <div className="shrink-0 w-20 text-right hidden lg:block">
                            <div className="tnum text-sm text-text-dim">{row.productionLost ? `−${row.productionLost.toFixed(1)}` : '—'}</div>
                            <div className="font-mono text-2xs text-text-mute uppercase tracking-wider">est. pts</div>
                        </div>
                    </li>
                ))}
            </ol>
            <p className="text-2xs text-text-dim mt-3">
                Weeks out and players are exact counts. Quality compares the market value of the players each team
                lost against the league median, and estimated points are modelled — see how this works.
            </p>
        </SectionCard>
    );
};

export default InjuryLuck;
