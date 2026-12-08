import { useState } from 'react';
import { Info, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/Dialog';
import { MIN_BASELINE_GAMES } from '../../../utils/injuryImpact';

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
                        </Detail>

                        <Term>These numbers are exact</Term>
                        <Detail>
                            Weeks out, weeks listed, players affected, and times a player was started while ruled out.
                            They are counts of what the report and the box scores actually say.
                        </Detail>

                        <Term>These numbers are estimates</Term>
                        <Detail>
                            Production lost, value-weighted burden, and games injuries may have swung. Each is modelled,
                            and each is labelled as an estimate wherever it appears.
                        </Detail>

                        <Term>Production lost</Term>
                        <Detail>
                            A player&rsquo;s baseline is their own average score in weeks the report did not list them &mdash; not a
                            league or positional average, which would invent production they never had. Bye weeks are left
                            out of that average and are never counted as weeks lost: the player would not have played
                            anyway, and averaging the non-game in would drag the baseline down and understate every later
                            loss. For each week they were ruled Out, we subtract what the slot actually returned: the real
                            score of the starter at their position with the lowest season average &mdash; the one a
                            manager would have sat for them. Picking that starter by whoever happened to score least
                            that week would give the comparison perfect hindsight and overstate every loss.
                            A baseline needs at least {MIN_BASELINE_GAMES} healthy games;
                            below that the player is still listed, but contributes nothing to any total, because a smaller
                            sample carries an error bar wider than the number it would produce.
                        </Detail>

                        <Term>Losses injuries may explain</Term>
                        <Detail>
                            For each defeat we compare the margin against what that week&rsquo;s absences cost: the absent
                            player&rsquo;s own average, minus the real score of the starter at his position with the
                            lowest season average. Where the cost is larger than the margin, the game is listed with both
                            numbers so you can judge it yourself.
                            <br /><br />
                            Two tiers, and the difference matters. A game counted <strong className="text-text">on a full
                            baseline</strong> uses the {MIN_BASELINE_GAMES}-game minimum that every points total on this page
                            uses. A game counted <strong className="text-text">on a thin sample</strong> relies on a player
                            with as little as one healthy game, which is far too shaky for a season total but can still answer
                            a single yes/no against a known margin. Thin-sample games are marked as such and are usually the
                            reason a team shows losses here while its points-lost figure looks small.
                            <br /><br />
                            Both sides of the comparison vary week to week, so this is indicative. It is not a claim that you
                            would have won those games &mdash; your opponent&rsquo;s score is taken as fixed, and a healthy
                            lineup changes nothing about theirs. Where an absent player had no healthy game at all, there is
                            nothing to estimate from and the game is counted neither way; the card says how many such weeks
                            there were.
                        </Detail>

                        <Term>Burden, and why it sets the league order</Term>
                        <Detail>
                            Burden is every week a player was ruled out, weighted by what that player is worth, shown against
                            the league median &mdash; so one week without a star outweighs three without a bench player, and
                            2.0&times; is twice the typical team&rsquo;s. Counting raw weeks instead would call those the same
                            injury.
                            <br /><br />
                            Points lost would be the more direct measure of cost, but it only exists for players with enough
                            healthy games, and how much of a roster that covers varies from team to team &mdash; one team can
                            have a baseline for under half its weeks out while another has every one. Ordering by it would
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
                            listed nothing that week &mdash; that is not the same as proven healthy. A player is left blank for weeks
                            they were not on this roster, so an injury before you acquired them is never counted against you.
                            Byes are marked separately, since a missing score there is a schedule gap, not an injury.
                        </Detail>

                        <Term>Known limits</Term>
                        <Detail>
                            About 96% of fantasy-relevant players on the report match to a Sleeper player; one that cannot be
                            matched is left out rather than guessed. The current week only appears once the league publishes
                            its report, usually Wednesday to Friday &mdash; until then the live status on the dashboard is the
                            better source.
                        </Detail>
                    </dl>
                </DialogContent>
            </Dialog>
        </>
    );
}

export default InjuryMethodologyButton;
