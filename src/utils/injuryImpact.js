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
import { getByeTeams } from './nflData.js';
import { eligibleForSlot, scoringSlots } from './lineupAssignment.js';

/** How many games of a player's own scoring his preseason projection is worth.
 *
 * Measured against this league's 2026 rosters two ways, which agreed. Taking
 * the 94 players with eight or more healthy games: decomposing the variance put
 * the projection's own error at 2.2 points a game against a weekly spread of
 * 6.2, making it worth 7.9 games of evidence; and predicting each player's
 * second half-season from his first put the best weight at 6 to 9, cutting the
 * error 40% against using his observed average alone.
 *
 * This is also why there is no minimum sample any more. A player hurt in week 2
 * used to be refused a baseline and contribute nothing, which answered the
 * question backwards: the players whose absence cost the most were the ones the
 * estimate could say least about. A short sample now leans on the projection
 * instead of being thrown away. */
export const PROJECTION_GAMES = 6;

const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const mid = sorted.length / 2;
    return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = value => Math.round(value * 10) / 10;

/** How the absent players would have landed against the starters they would
 * have displaced. One entry per absent player, carrying the real score of the
 * man whose slot he takes.
 *
 * Which starter gets displaced is decided on season average, NOT on that week's
 * lowest actual score. Picking by outcome gives the counterfactual perfect
 * hindsight — it benches whoever happened to bust, which no manager could have
 * known on Thursday — and inflates every gap it produces. The score subtracted
 * is still the real one that starter put up; only the choice of whom to
 * displace is modelled.
 *
 * Two absences at one position displace two DIFFERENT starters, the two weakest
 * by season average. Charging both against the same man would spend one lineup
 * slot twice.
 *
 * Whom an absentee could have displaced is decided by lineup SLOT, not by
 * position: a returning running back can take a FLEX off a wide receiver, and
 * in a superflex league off a second quarterback. Matching position to position
 * missed those swaps entirely and so understated every flex-league absence. */
function displace(matchup, players, absentees, seasonAverage, slots) {
    const absent = new Set(absentees.map(a => a.pid));
    // A player with no games on this roster yet has no average, so his own
    // score is the only thing there is to rank him by.
    const rank = pid => seasonAverage[pid] ?? matchup.players_points[pid];
    // `starters` runs one entry per scoring slot, in the league's own slot
    // order, so each man's slot is known by position in the array. Without the
    // slot list every starter stands in his own position's slot, which is the
    // same-position match this made before.
    const bench = (matchup.starters || [])
        .map((pid, i) => ({ pid, slot: slots?.[i] || players?.[pid]?.position }))
        .filter(({ pid, slot }) => pid && pid !== '0' && slot && !absent.has(pid)
            && Number.isFinite(matchup.players_points?.[pid]))
        .sort((a, b) => rank(a.pid) - rank(b.pid));
    const taken = [];
    // Strongest absentee first. With two men back a manager gives the better of
    // them the weaker slot and starts the other only if he still beats what is
    // left; going in any other order hands the weakest slot to whichever name
    // came first and changes the total.
    for (const player of [...absentees].sort((a, b) => b.spread.mean - a.spread.mean)) {
        // Started while out: no counterfactual to model, the slot he occupied
        // returned his own score and that is observed.
        if (player.started) {
            const own = matchup.players_points?.[player.pid];
            taken.push({ ...player, got: Number.isFinite(own) ? own : 0 });
            continue;
        }
        // The weakest starter in a slot this man is eligible for.
        const at = bench.findIndex(({ slot }) =>
            eligibleForSlot(players?.[player.pid] || { position: player.position }, slot));
        // He displaces a starter only if a manager would have expected less
        // from that starter. Otherwise he is the one who would have sat, and
        // his absence cost the lineup nothing. The absentee is judged on his
        // healthy average and the starter on his season one, which are the
        // best each has; they are not quite the same measure.
        if (at < 0 || rank(bench[at].pid) >= player.spread.mean) continue;
        const [next] = bench.splice(at, 1);
        taken.push({ ...player, got: matchup.players_points[next.pid] });
    }
    return taken;
}

/** Weekly fantasy scoring is wildly noisy — across this league a player's own
 * scores carry a standard deviation around 0.8x his mean. One or two games
 * cannot see that, and from a single game the sample spread is exactly zero,
 * which would claim certainty. So the sample is pooled with that general
 * figure, in pseudo-games, and a short sample widens the interval rather than
 * narrowing it. */
const PRIOR_CV = 0.8;
const PRIOR_GAMES = 3;

/** What one healthy week from this player was worth, and how far a week strays
 * from it: his own scoring over the weeks the report did not list him, pulled
 * toward his preseason projection by PROJECTION_GAMES pseudo-games.
 *
 * Unavailable weeks must be excluded BEFORE averaging, or the zeros they
 * contribute drag the average down and understate every later loss. Weeks he
 * never took the field in are excluded for the same reason, and so are weeks he
 * left it early: one snap and a zero is not a game he played (see injuryLog.js).
 * This is a per-GAME average, so it is taken over whole games at both tails —
 * an efficient short outing is dropped as well, which keeps the choice of what
 * to drop independent of the score it produced.
 *
 * The projection leads a one-game sample, splits a six-game one and barely
 * moves a full season's. Its own error, about 2 points a game, is left out of
 * the spread below: beside a weekly standard deviation of 6 it would not show. */
function expectationFor(row, played, byesKnown, projection) {
    // CLEAR only: a bye has no game, and a designated week is the very thing
    // being measured, so neither belongs in the average. Without this season's
    // bye weeks a bye is indistinguishable from a scoreless game, which would
    // average a non-game in and understate every loss, so nothing is drawn.
    if (!byesKnown) return null;
    const samples = Object.entries(row.weeks)
        .filter(([week, cell]) => cell.cell === CELL.CLEAR && played[week] && Number.isFinite(cell.points))
        .map(([, cell]) => cell.points);
    const games = samples.length;
    const prior = Number.isFinite(projection) && projection > 0 ? projection : null;
    if (!games && prior == null) return null;

    const weight = prior == null ? 0 : PROJECTION_GAMES;
    const observed = games ? mean(samples) : null;
    const average = games && prior != null ? (observed * games + prior * weight) / (games + weight)
        : games ? observed : prior;
    // One game says where a player scores but nothing about how far he swings,
    // so the sample spread is pooled with the general figure in pseudo-games.
    const spread = games > 1
        ? samples.reduce((sum, value) => sum + (value - observed) ** 2, 0) / (games - 1)
        : 0;
    const degrees = Math.max(0, games - 1);
    const general = (PRIOR_CV * average) ** 2;
    const pooled = (spread * degrees + general * PRIOR_GAMES) / (degrees + PRIOR_GAMES);
    // Predicting one more game, not the mean, so the mean's own error adds in.
    return { mean: average, sd: Math.sqrt(pooled * (1 + 1 / (games + weight))), games, projected: prior != null };
}

/** P(Z <= z) for the standard normal. Abramowitz & Stegun 7.1.26 on erf,
 * |error| < 1.5e-7 — far finer than anything this estimate deserves. */
function normalCdf(z) {
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t
        + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + sign * erf);
}

/** Each player's points per game while on this roster, the stand-in for what a
 * manager expected of him. Every week counts, injury zeros included: a player
 * who keeps missing games is one a manager sits sooner, which is the judgement
 * being approximated here. */
function seasonAverages(weeks, mine, played, players, season) {
    const totals = {};
    for (const week of weeks) {
        const matchup = mine[week];
        if (!matchup || !played[week]) continue;
        // A bye is a schedule gap, not a performance. Averaging the zero in
        // would make every player look fractionally worse than he is, and the
        // displacement test compares these averages against real production.
        const onBye = new Set(getByeTeams(season, week) || []);
        for (const pid of matchup.players || []) {
            if (onBye.has(players?.[pid]?.team)) continue;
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

function rosterSummary({ rosterId, seasonMatchups, injuriesByWeek, players, season, marketValues, participationByWeek, leftEarlyByWeek, slots, projectedPpg }) {
    const { weeks, rows, byesKnown } = buildInjuryLog({
        seasonMatchups, injuriesByWeek, rosterId, players, season, participationByWeek, leftEarlyByWeek,
    });
    const summary = {
        rosterId: Number(rosterId), weeks, byesKnown,
        // Counted after pass one, not as rows.length. Rows now open on any
        // evidence of unavailability rather than on the report naming a player,
        // which is right for the model and useless as a headline: it made this
        // 32 of a 33-man roster, every taxi player who missed a week included.
        // A man who has never been in the lineup was not a loss the manager
        // felt, so the count is of those who were, which is still exact.
        playersAffected: 0,
        outWeeks: 0, sidelinedWeeks: 0, designatedWeeks: 0, starterWeeksLost: 0, producedWhileDesignated: 0,
        leftEarlyWeeks: 0, leftEarlyStarts: 0,
        productionLost: 0, valueWeightedOutWeeks: 0, losses: 0, unestimatedOutWeeks: 0,
        players: [], closeLosses: [], expectedWinsLost: 0, baselinesSkipped: 0,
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

    const seasonAverage = seasonAverages(weeks, mine, played, players, season);
    const everStarted = new Set(weeks.flatMap(week => (mine[week]?.starters || []).filter(pid => pid && pid !== '0')));

    // Pass one: each player's own numbers, and who was absent in which week.
    const absentByWeek = {}, partialByWeek = {};
    for (const row of rows) {
        const spread = expectationFor(row, played, byesKnown, projectedPpg?.[row.pid]);
        const entry = {
            ...row,
            baseline: spread ? round(spread.mean) : null,
            baselineGames: spread?.games ?? 0,
            baselineProjected: spread?.projected ?? false,
            productionLost: null,
        };
        if (!spread) summary.baselinesSkipped++;

        for (const [week, cell] of Object.entries(row.weeks)) {
            // No game to miss, so a bye is never a week lost nor a loss of
            // production, whatever the report happened to say that week.
            if (cell.onBye) continue;
            // Ruled Out, or on the roster and sidelined with nothing on the
            // report, which is what injured reserve looks like from outside.
            // Counting only the first missed more absence than it caught:
            // 294 sidelined weeks across this league against 196 ruled Out.
            // A man who would not have started still costs nothing, because
            // displace() decides that; what changes is that he is now looked at.
            const sidelined = cell.cell === CELL.NO_GAME;
            if (cell.designation === 'Out' || sidelined) {
                if (sidelined) summary.sidelinedWeeks++;
                else summary.outWeeks++;
                if (cell.started) summary.starterWeeksLost++;
                const value = marketValues?.[row.pid];
                if (Number.isFinite(value)) summary.valueWeightedOutWeeks += value;
                if (!spread) summary.unestimatedOutWeeks++;
                if (mine[week] && played[week] && spread) {
                    absentByWeek[week] = absentByWeek[week] || [];
                    absentByWeek[week].push({ pid: row.pid, position: row.position, started: cell.started, spread });
                }
            }
            // Took the field and left it: not an absence, but not a healthy
            // game either. expectationFor already keeps it out of the average,
            // which stops a one-snap zero being banked as a full game.
            if (cell.cell === CELL.LEFT_EARLY) {
                summary.leftEarlyWeeks++;
                if (cell.started) summary.leftEarlyStarts++;
                if (cell.started && mine[week] && played[week] && spread && Number.isFinite(cell.points)) {
                    partialByWeek[week] = partialByWeek[week] || [];
                    partialByWeek[week].push({ pid: row.pid, spread, got: cell.points });
                }
            }
            if (cell.designation) summary.designatedWeeks++;
        }
        summary.producedWhileDesignated += row.producedWhileDesignated;
        const missedAny = Object.values(row.weeks).some(cell => !cell.onBye
            && (cell.designation === 'Out' || cell.cell === CELL.NO_GAME || cell.cell === CELL.LEFT_EARLY));
        if (missedAny && everStarted.has(row.pid)) summary.playersAffected++;
        summary.players.push(entry);
    }

    // Pass two: week by week, so two absences at one position cannot both be
    // charged against the same lineup slot.
    const lostByPlayer = {}, swingByWeek = {};
    for (const week of new Set([...Object.keys(absentByWeek), ...Object.keys(partialByWeek)])) {
        let gain = 0, variance = 0;
        for (const player of displace(mine[week], players, absentByWeek[week] || [], seasonAverage, slots)) {
            lostByPlayer[player.pid] = (lostByPlayer[player.pid] || 0) + Math.max(0, player.spread.mean - player.got);
            // No floor at zero here, unlike production lost. The swap is the one
            // a manager would have made before kickoff, so a healthy player who
            // lands BELOW the man he displaced really would have cost points.
            gain += player.spread.mean - player.got;
            variance += player.spread.sd ** 2;
        }
        // A man who left the game early displaced nobody: he was in the lineup
        // and his manager kept the fraction of a game he managed. The shortfall
        // is against his own healthy figure, and it IS floored at zero here,
        // unlike the swap above. There was no decision to second-guess, so a
        // short outing that still beat his average cost nothing — and claiming
        // a healthy week would have gone worse would pay the roster for a
        // benching, which is what an efficient few snaps looks like from here.
        for (const player of partialByWeek[week] || []) {
            const short = Math.max(0, player.spread.mean - player.got);
            if (!short) continue;
            lostByPlayer[player.pid] = (lostByPlayer[player.pid] || 0) + short;
            gain += short;
            variance += player.spread.sd ** 2;
        }
        swingByWeek[week] = { gain, sd: Math.sqrt(variance) };
    }
    for (const entry of summary.players) {
        if (entry.baseline == null) continue;
        entry.productionLost = round(lostByPlayer[entry.pid] || 0);
        summary.productionLost += lostByPlayer[entry.pid] || 0;
    }
    summary.productionLost = round(summary.productionLost);

    // Every defeat, and the chance it would have gone the other way with those
    // players available. Adding the chances up gives an expected number of
    // wins, which is the honest shape for an answer this uncertain: counting
    // games over a threshold scores a 51% call and a 99% one the same.
    for (const week of weeks) {
        const against = opponentPoints[week];
        if (!mine[week] || !Number.isFinite(against) || !played[week]) continue;
        const margin = against - mine[week].points;
        if (margin <= 0) continue;
        summary.losses++;
        const swing = swingByWeek[week];
        if (!swing) continue;
        const probability = swing.sd > 0
            ? 1 - normalCdf((margin - swing.gain) / swing.sd)
            : Number(swing.gain > margin);
        summary.expectedWinsLost += probability;
        // Below this a game is noise on the page while still counting in full
        // towards the total, which is where it belongs.
        if (probability >= 0.05) {
            summary.closeLosses.push({
                week: Number(week),
                margin: round(margin),
                gain: round(swing.gain),
                sd: round(swing.sd),
                probability: Math.round(probability * 100) / 100,
            });
        }
    }
    summary.closeLosses.sort((a, b) => b.probability - a.probability || a.week - b.week);
    summary.expectedWinsLost = round(summary.expectedWinsLost);
    return summary;
}

/**
 * Every roster's injury burden plus a league ranking, so one team's numbers
 * have something to be read against.
 */
export function summarizeInjuryImpact({
    seasonMatchups, injuriesByWeek, rosters, players, season, marketValues, participationByWeek,
    leftEarlyByWeek, rosterPositions, projectedPpg,
}) {
    const slots = scoringSlots(rosterPositions);
    const byRoster = {};
    for (const roster of rosters || []) {
        byRoster[roster.roster_id] = rosterSummary({
            rosterId: roster.roster_id, seasonMatchups, injuriesByWeek, players, season, marketValues,
            participationByWeek, leftEarlyByWeek, slots: slots.length ? slots : null, projectedPpg,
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
        || ((b.outWeeks + b.sidelinedWeeks) - (a.outWeeks + a.sidelinedWeeks))
        || (b.designatedWeeks - a.designatedWeeks)
        || (a.rosterId - b.rosterId));
    ranked.forEach((entry, i) => { byRoster[entry.rosterId].rank = i + 1; });

    return {
        byRoster, ranked, valuesKnown,
        medianWeeksMissed: median(ranked.map(r => r.outWeeks + r.sidelinedWeeks)),
        medianValueWeighted: median(ranked.map(r => r.valueWeightedOutWeeks)),
    };
}
