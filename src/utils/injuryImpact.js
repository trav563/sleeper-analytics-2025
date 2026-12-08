// What injuries cost one fantasy roster, built on the designations in
// injuryLog.js rather than on any zero-score proxy.
//
// This is NOT lineupOptimizer.js or perfectWeeks.js. Those ask "given who was
// available, did the manager choose correctly?" — the counterfactual changes
// the ASSIGNMENT. This asks "what did the manager never get to choose from?" —
// the counterfactual changes the POOL. Conflating them disagrees on sign: an
// injured player benched at 0.0 is a correct benching to the optimiser and a
// real loss here.
//
// Exact counts and modelled estimates are kept apart deliberately, because the
// UI has to label them differently.
import { buildInjuryLog, CELL } from './injuryLog.js';
import { weekWasPlayed } from './perfectWeeks.js';

/** Weekly fantasy scoring has a standard deviation around 60-80% of the mean,
 * so a baseline from fewer games than this carries an error bar wider than the
 * number it would produce. Below it we report no points at all. */
export const MIN_BASELINE_GAMES = 6;

const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const mid = sorted.length / 2;
    return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = value => Math.round(value * 10) / 10;

/** A player's own production when the injury report did not list them.
 * Unavailable weeks must be excluded BEFORE averaging, or the zeros they
 * contribute drag the baseline down and understate every later loss. */
function baselineFor(row, played, byesKnown, minGames = MIN_BASELINE_GAMES) {
    // CLEAR only: a bye has no game, and a designated week is the very thing
    // being measured, so neither belongs in the average. Without this season's
    // bye weeks a bye is indistinguishable from a scoreless game, which would
    // average a non-game in and understate every loss, so no baseline is drawn.
    if (!byesKnown) return { ppg: null, games: 0 };
    const samples = Object.entries(row.weeks)
        .filter(([week, cell]) => cell.cell === CELL.CLEAR && played[week] && Number.isFinite(cell.points))
        .map(([, cell]) => cell.points);
    if (samples.length < minGames) return { ppg: null, games: samples.length };
    return { ppg: mean(samples), games: samples.length };
}

/** What the lineup actually got in place of an absent player: the score of the
 * starter at his position the manager would have sat for him. Modelled, not
 * observed — there is no record of which slot a manager would have given him.
 *
 * Which starter gets displaced is decided on season average, NOT on that week's
 * lowest actual score. Picking by outcome gives the counterfactual perfect
 * hindsight — it benches whoever happened to bust, which no manager could have
 * known on Thursday — and inflates every gap it produces. The score returned is
 * still the real one that starter put up; only the choice of whom to displace
 * is modelled. */
function replacementPoints(matchup, players, position, seasonAverage) {
    const candidates = (matchup.starters || [])
        .filter(pid => pid && pid !== '0' && players?.[pid]?.position === position)
        .map(pid => ({ pid, points: matchup.players_points?.[pid] }))
        .filter(candidate => Number.isFinite(candidate.points));
    if (!candidates.length) return 0;
    // A player with no games on this roster yet has no average, so his own
    // score is the only thing there is to rank him by.
    const rank = candidate => seasonAverage[candidate.pid] ?? candidate.points;
    return candidates.reduce((low, candidate) => (rank(candidate) < rank(low) ? candidate : low)).points;
}

/** Each player's points per game while on this roster, the stand-in for what a
 * manager expected of him. Every week counts, injury zeros included: a player
 * who keeps missing games is one a manager sits sooner, which is the judgement
 * being approximated here. */
function seasonAverages(weeks, mine, played) {
    const totals = {};
    for (const week of weeks) {
        const matchup = mine[week];
        if (!matchup || !played[week]) continue;
        for (const pid of matchup.players || []) {
            const points = matchup.players_points?.[pid];
            if (!Number.isFinite(points)) continue;
            totals[pid] = totals[pid] || { sum: 0, games: 0 };
            totals[pid].sum += points;
            totals[pid].games++;
        }
    }
    const averages = {};
    for (const [pid, total] of Object.entries(totals)) averages[pid] = total.sum / total.games;
    return averages;
}

function rosterSummary({ rosterId, seasonMatchups, injuriesByWeek, players, season, marketValues }) {
    const { weeks, rows, byesKnown } = buildInjuryLog({ seasonMatchups, injuriesByWeek, rosterId, players, season });
    const summary = {
        rosterId: Number(rosterId), weeks, byesKnown,
        playersAffected: rows.length,
        outWeeks: 0, designatedWeeks: 0, starterWeeksLost: 0, producedWhileDesignated: 0,
        productionLost: 0, valueWeightedOutWeeks: 0, losses: 0, unestimatedOutWeeks: 0,
        players: [], gamesSwung: [], gamesPossiblySwung: [], baselinesSkipped: 0,
    };
    if (!rows.length) return summary;

    const mine = {}, opponentPoints = {}, played = {};
    for (const week of weeks) {
        const all = seasonMatchups[week] || [];
        played[week] = weekWasPlayed(all);
        const m = all.find(x => x.roster_id === Number(rosterId));
        if (!m) continue;
        mine[week] = m;
        const opponent = all.find(x => x.roster_id !== Number(rosterId) && x.matchup_id != null && x.matchup_id === m.matchup_id);
        if (opponent) opponentPoints[week] = opponent.points;
    }

    const seasonAverage = seasonAverages(weeks, mine, played);

    // Two baselines per player. The strict one needs a full sample and drives
    // every points total on screen. The thin one needs a single healthy game
    // and is used only to ask whether one week's margin was smaller than what
    // the absences cost -- a yes/no against a known number, where a wide error
    // bar is tolerable in a way a season total's would not be.
    const lostByWeek = {}, thinLostByWeek = {};
    for (const row of rows) {
        const { ppg, games } = baselineFor(row, played, byesKnown);
        const thin = baselineFor(row, played, byesKnown, 1).ppg;
        const entry = { ...row, baseline: ppg == null ? null : round(ppg), baselineGames: games, productionLost: null };
        if (ppg == null) summary.baselinesSkipped++;

        let lost = 0;
        for (const [week, cell] of Object.entries(row.weeks)) {
            // No game to miss, so a bye is never a week lost nor a loss of
            // production, whatever the report happened to say that week.
            if (cell.onBye) continue;
            if (cell.designation === 'Out') {
                summary.outWeeks++;
                if (cell.started) summary.starterWeeksLost++;
                const value = marketValues?.[row.pid];
                if (Number.isFinite(value)) summary.valueWeightedOutWeeks += value;
                if (thin == null) summary.unestimatedOutWeeks++;
                if (mine[week] && played[week]) {
                    // Started while out: no counterfactual to model, the slot
                    // he occupied returned his own score and that is observed.
                    const own = mine[week].players_points?.[row.pid];
                    const got = cell.started
                        ? (Number.isFinite(own) ? own : 0)
                        : replacementPoints(mine[week], players, row.position, seasonAverage);
                    if (ppg != null) {
                        const gap = Math.max(0, ppg - got);
                        lost += gap;
                        lostByWeek[week] = (lostByWeek[week] || 0) + gap;
                    }
                    if (thin != null) {
                        thinLostByWeek[week] = (thinLostByWeek[week] || 0) + Math.max(0, thin - got);
                    }
                }
            }
            if (cell.designation) summary.designatedWeeks++;
        }
        if (ppg != null) { entry.productionLost = round(lost); summary.productionLost += lost; }
        summary.producedWhileDesignated += row.producedWhileDesignated;
        summary.players.push(entry);
    }
    summary.productionLost = round(summary.productionLost);

    // A loss smaller than what the absences plausibly cost. Two high-variance
    // quantities, so this is indicative and must be labelled as such.
    for (const week of weeks) {
        const against = opponentPoints[week];
        if (!mine[week] || !Number.isFinite(against) || !played[week]) continue;
        const margin = against - mine[week].points;
        if (margin <= 0) continue;
        summary.losses++;

        const lost = lostByWeek[week] || 0;
        const thinLost = thinLostByWeek[week] || 0;
        if (lost > margin) summary.gamesSwung.push({ week, margin: round(margin), lost: round(lost) });
        // Only reported where the strict baseline could not already show it,
        // so the two counts never describe the same game twice.
        else if (thinLost > margin) summary.gamesPossiblySwung.push({ week, margin: round(margin), lost: round(thinLost) });
    }
    return summary;
}

/**
 * Every roster's injury burden plus a league ranking, so one team's numbers
 * have something to be read against.
 */
export function summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season, marketValues }) {
    const byRoster = {};
    for (const roster of rosters || []) {
        byRoster[roster.roster_id] = rosterSummary({
            rosterId: roster.roster_id, seasonMatchups, injuriesByWeek, players, season, marketValues,
        });
    }
    // Ranking by raw out-weeks treats a league-winning RB and a bench tight end
    // as the same loss, so it weights each absent week by what that player is
    // worth. Production lost would be the more direct measure of cost, but its
    // coverage swings by team -- one roster in this league has a baseline for
    // only 45% of its out-weeks against 100% for others -- so it would rank
    // teams by how measurable their injuries were. Market value is known for
    // 90-100% of every team's, which is what makes it the fairer sort key.
    const valuesKnown = Object.values(byRoster).some(entry => entry.valueWeightedOutWeeks > 0);
    const ranked = Object.values(byRoster).sort((a, b) =>
        (valuesKnown ? b.valueWeightedOutWeeks - a.valueWeightedOutWeeks : 0)
        || (b.outWeeks - a.outWeeks)
        || (b.designatedWeeks - a.designatedWeeks)
        || (a.rosterId - b.rosterId));
    ranked.forEach((entry, i) => { byRoster[entry.rosterId].rank = i + 1; });

    return {
        byRoster, ranked, valuesKnown,
        medianOutWeeks: median(ranked.map(r => r.outWeeks)),
        medianValueWeighted: median(ranked.map(r => r.valueWeightedOutWeeks)),
    };
}
