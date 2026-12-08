import { useState } from 'react';
import { Info, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/Dialog';
import { PROJECTION_GAMES } from '../../../utils/injuryImpact';

const Term = ({ children }) => <dt className="text-sm font-semibold text-text mt-3">{children}</dt>;
const Detail = ({ children }) => <dd className="text-sm text-text-dim mt-1">{children}</dd>;

/** Every injury section opens this. The numbers mix exact counts with
 * modelled estimates, and a reader who cannot tell them apart will over-trust
 * the estimates — so the explanation ships with the numbers, not beside them. */
export function InjuryMethodologyButton({ className = '' }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="How injury impact is calculated"
                className={`inline-flex items-center gap-1.5 min-h-11 px-2 -mr-2 font-mono text-2xs uppercase tracking-wider text-text-mute hover:text-signal ${className}`}
            >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                How this works
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-xl bg-bg-1 border border-line">
                    <DialogHeader className="flex-row items-start justify-between gap-4 pb-2">
                        <div>
                            <div className="text-2xs font-bold tracking-wider uppercase text-text-mute">Methodology</div>
                            <DialogTitle className="font-display text-md text-text mt-1">How injury impact is calculated</DialogTitle>
                        </div>
                        <button type="button" onClick={() => setOpen(false)} aria-label="Close"
                            className="shrink-0 inline-flex items-center justify-center h-11 w-11 -mt-2 -mr-2 text-text-mute hover:text-text">
                            <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </DialogHeader>

                    <dl className="px-6 pb-6">
                        <Term>Where the data comes from</Term>
                        <Detail>
                            The official NFL weekly injury report, published as an open dataset by{' '}
                            <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noreferrer noopener" className="text-signal underline">nflverse</a>.
                            Sleeper only exposes a player&rsquo;s status right now, with no week attached, so the season history
                            could not be rebuilt from it. Each section header shows when the report was last updated.
                            <br /><br />
                            One thing the report cannot say is who actually took the field: a player placed on injured
                            reserve stops being filed on it altogether, so those weeks carry no designation at all. For
                            that, Sleeper&rsquo;s weekly stats supply who was credited with a game, which is what keeps a
                            long absence from being read as a run of healthy weeks.
                        </Detail>

                        <Term>These numbers are exact</Term>
                        <Detail>
                            Weeks missed, weeks listed, players affected, and times a player was started while
                            unavailable. They are counts of what the report, the box scores and the weekly stats
                            actually say.
                            <br /><br />
                            <strong className="text-text">Weeks missed</strong> is two things added together: weeks the
                            official report ruled a player Out, and weeks he was on the roster, carried no designation
                            and still took no part in a game. The second is mostly injured reserve, and it is routinely the
                            larger of the two, so counting only the report would miss much of a roster&rsquo;s
                            unavailability. The card splits the two so you can see which is which.
                            <br /><br />
                            A man who would not have started that week still costs nothing, sidelined or not; that is
                            decided the same way for both.
                        </Detail>

                        <Term>These numbers are estimates</Term>
                        <Detail>
                            Production lost, value-weighted burden, and the losses injuries may explain. Each is modelled,
                            and each is labelled as an estimate wherever it appears. A player whose baseline leans on his
                            preseason projection rather than on games played is marked as such where he is listed.
                        </Detail>

                        <Term>Production lost</Term>
                        <Detail>
                            A player&rsquo;s baseline is their own average score in weeks the report did not list them &mdash; not a
                            league or positional average, which would invent production they never had. Bye weeks are left
                            out of that average and are never counted as weeks lost: the player would not have played
                            anyway, and averaging the non-game in would drag the baseline down and understate every later
                            loss. So are weeks the player never appeared in an NFL game, which is almost always a spell
                            on injured reserve: he scored nothing because he was not available, and counting those zeros
                            as healthy games was deflating exactly the players whose absence cost the most.
                            For each week they were ruled Out, we subtract what the slot actually returned: the real
                            score of the starter with the lowest season average in a lineup slot they could have filled
                            &mdash; the one a manager would have sat for them. That is by slot, not by position, so a
                            returning running back can take a flex off a receiver. Picking that starter by whoever
                            happened to score least that week would give the comparison perfect hindsight and overstate
                            every loss.
                        </Detail>

                        <Term>Where the baseline comes from when there are barely any healthy games</Term>
                        <Detail>
                            A player hurt in week 2 has almost nothing to average, and that is exactly the player whose
                            absence mattered most &mdash; so his own games are pulled toward what he was{' '}
                            <strong className="text-text">projected to average before the season started</strong>. Those
                            projections are published before week 1 and never revised, so a player who tore a knee in
                            week 2 still carries the season he was expected to have: it is an estimate of his worth that
                            the injury being measured cannot have touched. They are his own numbers too, not a league or
                            positional average &mdash; a fringe receiver is projected like a fringe receiver.
                            <br /><br />
                            A projection is worth about {PROJECTION_GAMES} games of a player&rsquo;s own scoring. That is
                            measured, not assumed: against this league&rsquo;s rosters it predicts a player&rsquo;s own
                            average to within about 2 points a game, where one week of his scoring swings by about 6, and
                            using it cuts the error in predicting his rest-of-season average by roughly 40% against his
                            observed average alone. So it leads a one-game sample, splits a {PROJECTION_GAMES}-game one,
                            and barely moves a full season&rsquo;s.
                            <br /><br />
                            This is why there is no minimum game count. The old rule refused a baseline below
                            {' '}{PROJECTION_GAMES} healthy games and left those players out of every total, which
                            answered the question backwards. The one case still left blank is a player with no healthy
                            game <em>and</em> no projection, and the card says how many of those there were. If the
                            projections cannot be loaded at all, the baselines fall back to observed games alone.
                        </Detail>

                        <Term>Losses injuries may explain</Term>
                        <Detail>
                            For each defeat we work out what the week&rsquo;s absences were worth &mdash; each absent
                            player&rsquo;s own healthy average, minus the real score of the starter he would have
                            displaced &mdash; and how uncertain that figure is. From those two numbers comes the chance
                            the defeat would have gone the other way. Adding that chance up across every defeat gives
                            the figure on the card.
                            <br /><br />
                            That is why it reads <strong className="text-text">&asymp;1.4 of 4</strong> rather than a
                            whole number. Counting the games where the absences simply outweighed the margin scores a
                            51% call and a 99% one exactly the same, and weekly fantasy scoring is nowhere near steady
                            enough to justify that. A player&rsquo;s own week-to-week spread is typically about 80% of
                            his average.
                            <br /><br />
                            That spread is also how a short sample is handled, so there is no minimum game count here.
                            One healthy game fixes roughly where a player scores but says nothing about how far he
                            swings, so the sample is pooled with the general figure above: fewer games means a wider
                            interval and a chance closer to a coin flip, never a more confident answer. Each game is
                            listed with its margin, what the absences were worth, and the give either side of it.
                            Games under 5% are left off the list but still count towards the total.
                            <br /><br />
                            The limits are worth knowing. Scores are treated as a normal bell curve, which real fantasy
                            weeks only roughly follow. Your opponent&rsquo;s score is taken as fixed &mdash; a healthy
                            lineup of yours changes nothing about theirs. And where an absent player had no healthy
                            game at all, there is nothing to estimate from and he contributes nothing; the card says
                            how many such weeks there were.
                        </Detail>

                        <Term>Burden, and why it sets the league order</Term>
                        <Detail>
                            Burden is every week a player was unavailable, weighted by what that player is worth, shown against
                            the league median &mdash; so one week without a star outweighs three without a bench player, and
                            2.0&times; is twice the typical team&rsquo;s. Counting raw weeks instead would call those the same
                            injury.
                            <br /><br />
                            Points lost would be the more direct measure of cost, but it only exists for players with enough
                            healthy games, and how much of a roster that covers varies from team to team. Ordering by it would
                            rank teams partly by how measurable their injuries happened to be, so burden sorts the table and
                            points lost stays on screen beside it.
                            <br /><br />
                            Because the value is today&rsquo;s, an injured player is already marked down &mdash; which means this
                            <em>understates</em> what an early-season injury cost at the time. If market values cannot be
                            loaded at all, the table falls back to ranking by weeks out and says so.
                        </Detail>

                        <Term>Reading the week strip</Term>
                        <Detail>
                            One cell per week. <strong className="text-text">Not on the report</strong> means the official report
                            listed nothing that week &mdash; that is not the same as proven healthy.
                            <strong className="text-text"> Did not play, nothing reported</strong> is the week he was on the
                            roster, carried no designation and still took no part in a game, which is what a stay on injured
                            reserve looks like from the outside; those weeks are kept out of every average.
                            A player is left blank for weeks
                            they were not on this roster, so an injury before you acquired them is never counted against you.
                            Byes are marked separately, since a missing score there is a schedule gap, not an injury.
                        </Detail>

                        <Term>Known limits</Term>
                        <Detail>
                            About 96% of fantasy-relevant players on the report match to a Sleeper player; one that cannot be
                            matched is left out rather than guessed. The current week only appears once the league publishes
                            its report, usually Wednesday to Friday &mdash; until then the live status on the dashboard is the
                            better source. If Sleeper&rsquo;s weekly stats cannot be loaded, every unreported week counts as a
                            healthy one again, which understates the estimates rather than inventing anything.
                        </Detail>
                    </dl>
                </DialogContent>
            </Dialog>
        </>
    );
}

export default InjuryMethodologyButton;
