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
const round = value => Math.round(value * 10) / 10;

/** A player's own production when the injury report did not list them.
 * Unavailable weeks must be excluded BEFORE averaging, or the zeros they
 * contribute drag the baseline down and understate every later loss. */
function baselineFor(row, played, byesKnown) {
    // CLEAR only: a bye has no game, and a designated week is the very thing
    // being measured, so neither belongs in the average. Without this season's
    // bye weeks a bye is indistinguishable from a scoreless game, which would
    // average a non-game in and understate every loss, so no baseline is drawn.
    if (!byesKnown) return { ppg: null, games: 0 };
    const samples = Object.entries(row.weeks)
        .filter(([week, cell]) => cell.cell === CELL.CLEAR && played[week] && Number.isFinite(cell.points))
        .map(([, cell]) => cell.points);
    if (samples.length < MIN_BASELINE_GAMES) return { ppg: null, games: samples.length };
    return { ppg: mean(samples), games: samples.length };
}

/** What the lineup actually got in place of an absent player: the weakest
 * starter at his position that week. Modelled, not observed — there is no
 * record of which slot a manager would have given him. */
function replacementPoints(matchup, players, position) {
    const scores = (matchup.starters || [])
        .filter(pid => pid && pid !== '0' && players?.[pid]?.position === position)
        .map(pid => matchup.players_points?.[pid])
        .filter(Number.isFinite);
    return scores.length ? Math.min(...scores) : 0;
}

function rosterSummary({ rosterId, seasonMatchups, injuriesByWeek, players, season, marketValues }) {
    const { weeks, rows, byesKnown } = buildInjuryLog({ seasonMatchups, injuriesByWeek, rosterId, players, season });
    const summary = {
        rosterId: Number(rosterId), weeks, byesKnown,
        playersAffected: rows.length,
        outWeeks: 0, designatedWeeks: 0, starterWeeksLost: 0, producedWhileDesignated: 0,
        productionLost: 0, valueWeightedOutWeeks: 0,
        players: [], gamesSwung: [], baselinesSkipped: 0,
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

    const lostByWeek = {};
    for (const row of rows) {
        const { ppg, games } = baselineFor(row, played, byesKnown);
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
                if (ppg != null && mine[week] && played[week]) {
                    // Started-while-out resolves naturally: he is the weakest
                    // starter at his position, so the slot returned his own score.
                    const got = replacementPoints(mine[week], players, row.position);
                    const gap = Math.max(0, ppg - got);
                    lost += gap;
                    lostByWeek[week] = (lostByWeek[week] || 0) + gap;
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
        const lost = lostByWeek[week];
        const against = opponentPoints[week];
        if (!lost || !mine[week] || !Number.isFinite(against) || !played[week]) continue;
        const margin = against - mine[week].points;
        if (margin > 0 && lost > margin) summary.gamesSwung.push({ week, margin: round(margin), lost: round(lost) });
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
    const ranked = Object.values(byRoster)
        .sort((a, b) => (b.outWeeks - a.outWeeks) || (b.designatedWeeks - a.designatedWeeks) || (a.rosterId - b.rosterId));
    ranked.forEach((entry, i) => { byRoster[entry.rosterId].rank = i + 1; });

    const outWeeks = ranked.map(r => r.outWeeks).sort((a, b) => a - b);
    const median = outWeeks.length
        ? (outWeeks.length % 2 ? outWeeks[(outWeeks.length - 1) / 2]
            : (outWeeks[outWeeks.length / 2 - 1] + outWeeks[outWeeks.length / 2]) / 2)
        : 0;
    return { byRoster, ranked, medianOutWeeks: median };
}
