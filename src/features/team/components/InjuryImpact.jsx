import { SectionCard } from '../../../components/ui/SectionCard';
import { StatCell } from '../../../components/ui/StatCell';
import { formatWeekRanges } from '../../../utils/injuryLog';
import { InjuryMethodologyButton } from './InjuryMethodology';

const ordinal = n => {
    const suffix = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return `${n}${suffix}`;
};

/** Exact counts above, modelled estimates below and visibly separated, so the
 * two never read as the same kind of number. */
const InjuryImpact = ({ summary, teamCount, medianWeeksMissed, valuesKnown }) => {
    if (!summary || !summary.playersAffected) return null;

    const { outWeeks, sidelinedWeeks, leftEarlyWeeks, starterWeeksLost, playersAffected, producedWhileDesignated,
        productionLost, closeLosses, expectedWinsLost, losses, unestimatedOutWeeks,
        rank, baselinesSkipped, players, byesKnown } = summary;
    const listedWeeks = [...closeLosses].map(g => g.week).sort((a, b) => a - b);
    const worstHit = [...players]
        .filter(p => p.productionLost)
        .sort((a, b) => b.productionLost - a.productionLost)
        .slice(0, 3);
    // Every week he was unavailable, not just the ones the report named: a
    // player on injured reserve drops off it entirely.
    const weeksMissed = outWeeks + sidelinedWeeks;
    const relative = medianWeeksMissed > 0 ? weeksMissed / medianWeeksMissed : null;

    return (
        <SectionCard
            eyebrow="Availability"
            title="What injuries cost this team"
            action={<InjuryMethodologyButton />}
        >
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <StatCell label="Weeks missed" value={weeksMissed} tone={weeksMissed ? 'signal' : 'default'} />
                <StatCell label="Players hit" value={playersAffected} />
                <StatCell label="Started anyway" value={starterWeeksLost} />
                <StatCell label="Played hurt" value={producedWhileDesignated} />
            </div>
            <p className="font-mono text-2xs text-text-mute uppercase tracking-wider mt-2">
                Exact counts · {outWeeks} ruled out on the report, {sidelinedWeeks} sidelined with nothing reported
                {relative ? ` · ${relative.toFixed(1)}× the league median` : ''}
            </p>
            {/* Not added into weeks missed: he was there, so it is not a week
                without him. It still costs points, which the estimate carries. */}
            {leftEarlyWeeks ? (
                <p className="font-mono text-2xs text-text-mute uppercase tracking-wider">
                    Plus {leftEarlyWeeks} {leftEarlyWeeks === 1 ? 'game' : 'games'} a player left early, counted in the estimate below, not above
                </p>
            ) : null}
            {/* Kept off the line above: the rank weights each absence by what the
                player is worth, so it is not one of the exact counts. */}
            {valuesKnown && rank && teamCount ? (
                <p className="text-2xs text-text-dim mt-1">
                    {ordinal(rank)} hardest hit of {teamCount}, weighting every week missed by what that player is worth
                </p>
            ) : null}

            <div className="mt-4 pt-4 border-t border-line">
                <p className="font-mono text-2xs text-text-mute uppercase tracking-wider mb-2">Estimated · see how this works</p>
                <div className="grid sm:grid-cols-2 gap-2">
                    <div className="rounded-lg bg-bg-2 border border-line px-4 py-3">
                        <div className="text-2xs text-text-mute font-bold tracking-wider uppercase">Production lost</div>
                        <div className="tnum font-display font-extrabold text-[32px] leading-none mt-1 text-text">
                            {productionLost ? `${productionLost.toFixed(1)}` : '—'}
                            {productionLost ? <span className="text-sm font-semibold text-text-dim ml-1">pts</span> : null}
                        </div>
                        <p className="text-2xs text-text-dim mt-1.5">
                            {!byesKnown
                                ? 'This season’s bye weeks aren’t known yet, so a bye cannot be told apart from a scoreless game and no honest baseline can be drawn.'
                                : productionLost
                                    ? 'Versus each player’s own healthy average, pulled toward his preseason projection where he has few healthy games, less what the starter he would have replaced actually scored. A game he started and left early counts the shortfall against that average instead, since nobody came in for him. Byes, designated weeks, and weeks he never played or left early are kept out of the average itself.'
                                    : 'No absence here could be measured against anything.'}
                            {byesKnown && baselinesSkipped ? ` ${baselinesSkipped} player${baselinesSkipped > 1 ? 's' : ''} had neither a healthy game nor a projection.` : ''}
                        </p>
                    </div>
                    <div className="rounded-lg bg-bg-2 border border-line px-4 py-3">
                        <div className="text-2xs text-text-mute font-bold tracking-wider uppercase">Losses injuries may explain</div>
                        <div className="tnum font-display font-extrabold text-[32px] leading-none mt-1 text-text">
                            {expectedWinsLost ? `≈${expectedWinsLost.toFixed(1)}` : '—'}
                            {expectedWinsLost && losses ? <span className="text-sm font-semibold text-text-dim ml-1">of {losses}</span> : null}
                        </div>
                        <p className="text-2xs text-text-dim mt-1.5">
                            {expectedWinsLost
                                ? <>Every defeat&rsquo;s chance of going the other way with those players available, added up &mdash; not a count of games you would have won.{listedWeeks.length ? ` ${listedWeeks.length === 1 ? 'The one worth looking at is' : 'The ones worth looking at are'} ${formatWeekRanges(listedWeeks)}.` : ''}</>
                                : losses
                                    ? `None of your ${losses} ${losses === 1 ? 'loss was' : 'losses were'} within reach of what the absences cost.`
                                    : 'No losses to explain.'}
                            {unestimatedOutWeeks ? ` ${unestimatedOutWeeks} out ${unestimatedOutWeeks === 1 ? 'week' : 'weeks'} had neither a healthy game nor a projection to estimate from, so some games cannot be judged either way.` : ''}
                        </p>
                    </div>
                </div>

                {closeLosses.length ? (
                    <>
                    <p className="font-mono text-2xs text-text-mute uppercase tracking-wider mt-4 mb-1">
                        The games · margin vs what the absences were worth
                    </p>
                    <ul className="space-y-1">
                        {[...closeLosses].sort((a, b) => a.week - b.week).map(g => (
                            <li key={g.week} className="flex items-baseline justify-between gap-3 text-sm">
                                <span className="text-text-dim">
                                    Week {g.week}
                                    <span className="font-mono text-2xs text-text-mute uppercase tracking-wider ml-2">
                                        lost by {g.margin.toFixed(1)} · worth {g.gain < 0 ? '\u2212' : ''}{Math.abs(g.gain).toFixed(1)} ± {g.sd.toFixed(1)}
                                    </span>
                                </span>
                                <span className="tnum font-semibold shrink-0 text-text">
                                    {Math.round(g.probability * 100)}%
                                </span>
                            </li>
                        ))}
                    </ul>
                    </>
                ) : null}

                {worstHit.length ? (
                    <>
                    <p className="font-mono text-2xs text-text-mute uppercase tracking-wider mt-4 mb-1">
                        Worst hit · own average vs what the slot returned
                    </p>
                    <ul className="space-y-1">
                        {worstHit.map(p => (
                            <li key={p.pid} className="flex items-baseline justify-between gap-3 text-sm">
                                {/* Wraps rather than truncates: the mono detail says whether
                                    the number came from games or from a projection, and an
                                    ellipsis at 375px swallowed exactly that. */}
                                <span className="text-text-dim min-w-0">
                                    {p.name}
                                    <span className="font-mono text-2xs text-text-mute uppercase tracking-wider ml-2">
                                        {/* Saying "over 2 healthy" of a number the projection largely
                                            set would credit the sample with work it did not do. */}
                                        {p.baseline} ppg {!p.baselineGames ? 'projected'
                                            : p.baselineProjected
                                                ? `· ${p.baselineGames} healthy + proj`
                                                : `over ${p.baselineGames} healthy`}
                                    </span>
                                </span>
                                <span className="tnum font-semibold text-text shrink-0">−{p.productionLost.toFixed(1)}</span>
                            </li>
                        ))}
                    </ul>
                    </>
                ) : null}
            </div>
        </SectionCard>
    );
};

export default InjuryImpact;
