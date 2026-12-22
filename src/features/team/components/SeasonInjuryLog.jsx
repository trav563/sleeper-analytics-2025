import { useMemo } from 'react';
import { SectionCard } from '../../../components/ui/SectionCard';
import { PlayerHeadshot } from '../../../components/ui/PlayerHeadshot';
import { buildInjuryLog, formatWeekRanges, designationWeeks, cellWeeks, CELL } from '../../../utils/injuryLog';
import { InjuryMethodologyButton } from './InjuryMethodology';

// A cell has to say "we don't know" as clearly as it says "out", or a season
// with no recorded report reads as a season of perfect health.
const CELL_STYLE = {
    [CELL.OUT]: 'bg-bad',
    [CELL.DOUBTFUL]: 'bg-[color-mix(in_oklab,var(--bad)_60%,var(--bg-3))]',
    [CELL.QUESTIONABLE]: 'bg-warn',
    [CELL.PRODUCED]: 'bg-[color-mix(in_oklab,var(--good)_50%,var(--bg-3))]',
    [CELL.BYE]: 'bg-bg-3 ring-1 ring-inset ring-line-strong',
    [CELL.NO_GAME]: 'bg-[color-mix(in_oklab,var(--bad)_18%,var(--bg-3))]',
    // Amber, not red: he did play. Muted well below the solid warn of a
    // Questionable week so the two never read as the same cell.
    [CELL.LEFT_EARLY]: 'bg-[color-mix(in_oklab,var(--warn)_35%,var(--bg-3))]',
    [CELL.CLEAR]: 'bg-bg-3',
    [CELL.OFF_ROSTER]: 'bg-transparent ring-1 ring-inset ring-[var(--line)]',
};
const CELL_LABEL = {
    [CELL.OUT]: 'Out',
    [CELL.DOUBTFUL]: 'Doubtful',
    [CELL.QUESTIONABLE]: 'Questionable',
    [CELL.PRODUCED]: 'Designated but played',
    [CELL.BYE]: 'Bye week',
    [CELL.NO_GAME]: 'Did not play, nothing reported',
    [CELL.LEFT_EARLY]: 'Left the game early',
    [CELL.CLEAR]: 'Not on the report',
    [CELL.OFF_ROSTER]: 'Not on this roster',
};
const LEGEND = [CELL.OUT, CELL.DOUBTFUL, CELL.QUESTIONABLE, CELL.PRODUCED, CELL.BYE, CELL.NO_GAME, CELL.LEFT_EARLY, CELL.CLEAR, CELL.OFF_ROSTER];

const describeCell = (week, cell) => {
    const base = `Week ${week}: ${CELL_LABEL[cell.cell] || 'Unknown'}`;
    const detail = [cell.injury, cell.started ? 'started' : null].filter(Boolean).join(', ');
    return detail ? `${base} (${detail})` : base;
};

// Tapping the strip spells out the weeks: hover titles never show on a phone.
function WeekStrip({ weeks, row }) {
    const notable = weeks.filter(week => row.weeks[week] && ![CELL.CLEAR, CELL.OFF_ROSTER].includes(row.weeks[week].cell));
    return (
        <details>
        <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer max-md:min-h-11 flex items-center">
        <div className="flex-1 flex gap-px" role="img" aria-label={`Week by week availability for ${row.name}`}>
            {weeks.map(week => {
                const cell = row.weeks[week] || { cell: CELL.OFF_ROSTER };
                return (
                    <span
                        key={week}
                        title={describeCell(week, cell)}
                        className={`h-5 flex-1 min-w-[6px] rounded-sm ${CELL_STYLE[cell.cell] || CELL_STYLE[CELL.CLEAR]}`}
                    />
                );
            })}
        </div>
        </summary>
        <ul className="mb-2 space-y-1 text-xs text-text-dim">
            {notable.map(week => <li key={week}>{describeCell(week, row.weeks[week])}</li>)}
        </ul>
        </details>
    );
}

const SeasonInjuryLog = ({ league, roster, players, seasonMatchups, injuriesByWeek, participationByWeek, leftEarlyByWeek, updated, unavailable }) => {
    const { weeks, rows } = useMemo(() => buildInjuryLog({
        seasonMatchups, injuriesByWeek, rosterId: roster?.roster_id, players, season: league?.season,
        participationByWeek, leftEarlyByWeek,
    }), [seasonMatchups, injuriesByWeek, roster?.roster_id, players, league?.season, participationByWeek, leftEarlyByWeek]);

    if (unavailable) {
        return (
            <SectionCard eyebrow="Availability" title="Season injury log">
                <p className="text-sm text-text-dim">The injury report is unavailable right now. Everything else on this page is unaffected.</p>
            </SectionCard>
        );
    }
    if (!weeks.length) return null;

    const stamp = updated ? new Date(updated) : null;
    const asOf = stamp && !Number.isNaN(stamp.valueOf())
        ? stamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : null;

    return (
        <SectionCard eyebrow="Availability" title="Season injury log" action={<InjuryMethodologyButton />}>
            <p className="font-mono text-2xs text-text-mute uppercase tracking-wider -mt-2 mb-3">
                Official NFL injury report via nflverse{asOf ? ` · updated ${asOf}` : ''} · weeks 1–{weeks[weeks.length - 1]}
            </p>

            {!rows.length ? (
                <p className="text-sm text-text-dim">
                    No player on this roster appeared on the official injury report in weeks 1–{weeks[weeks.length - 1]}.
                </p>
            ) : (
                <>
                    <div className="hidden md:flex items-center gap-4 px-2.5 mb-1.5" aria-hidden="true">
                        <div className="w-[46%]" />
                        <div className="flex-1 flex gap-px font-mono text-[9px] text-text-mute tabular-nums">
                            {weeks.map(week => (
                                <span key={week} className="flex-1 text-center">{week}</span>
                            ))}
                        </div>
                    </div>
                    <ul className="space-y-2">
                        {rows.map(row => {
                            const out = designationWeeks(row, 'Out');
                            const iffy = [...designationWeeks(row, 'Doubtful'), ...designationWeeks(row, 'Questionable')];
                            const early = cellWeeks(row, CELL.LEFT_EARLY);
                            return (
                                <li key={row.pid} className="min-h-11 bg-bg-2 border border-line rounded-md p-2.5 md:flex md:items-center md:gap-4">
                                    <div className="flex items-center gap-3 min-w-0 md:w-[46%]">
                                        <PlayerHeadshot playerId={row.pid} name={row.name} size={32} />
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-text leading-none truncate">{row.name}</p>
                                            <p className="font-mono text-2xs text-text-mute mt-1 uppercase tracking-wider">
                                                {row.team || 'FA'} · {row.position}
                                                {row.outWeeks ? <> · <span className="text-bad">{row.outWeeks} out</span></> : null}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="mt-2.5 md:mt-0 md:flex-1 min-w-0">
                                        <WeekStrip weeks={weeks} row={row} />
                                        {/* Wraps rather than truncates. The week lists are the row's
                                            evidence, and at 375px an ellipsis cut the last of them —
                                            which is now "left early", the one the report cannot say. */}
                                        <p className="font-mono text-2xs text-text-dim mt-1.5">
                                            {out.length ? <span className="text-bad">Out {formatWeekRanges(out)}</span> : null}
                                            {out.length && iffy.length ? ' · ' : null}
                                            {iffy.length ? <span className="text-warn">Listed {formatWeekRanges(iffy)}</span> : null}
                                            {early.length ? <>{out.length || iffy.length ? ' · ' : null}<span className="text-warn">Left early {formatWeekRanges(early)}</span></> : null}
                                            {row.producedWhileDesignated ? ` · played ${row.producedWhileDesignated}` : null}
                                        </p>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>

                    <ul className="flex flex-wrap gap-x-3 gap-y-1.5 mt-3 pt-3 border-t border-line">
                        {LEGEND.map(key => (
                            <li key={key} className="flex items-center gap-1.5 font-mono text-2xs text-text-mute uppercase tracking-wider">
                                <span className={`h-3 w-3 rounded-sm shrink-0 ${CELL_STYLE[key]}`} />
                                {CELL_LABEL[key]}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </SectionCard>
    );
};

export default SeasonInjuryLog;
