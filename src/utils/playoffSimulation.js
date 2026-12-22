import { medianScore } from './leagueRecords';

// FNV-1a 32-bit hash → unsigned int. Used to derive a deterministic PRNG seed
// from a stable composite string of the simulation inputs.
function hashSeed(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

// mulberry32 PRNG. Given the same seed, always produces the same sequence.
function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Standard normal sample (Box-Muller) driven by the seeded PRNG.
function gaussian(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Same weekly-score model as src/lib/winProbability.js:
// score ~ Normal(ppg, (ppg * 0.18)^2). Sampling scores (instead of a fixed
// ppg ratio) gives wins realistic variance AND makes the points-for
// tiebreaker vary across simulations instead of resolving identically.
const VARIANCE_FACTOR = 0.18;

/** One score per roster feeds both competitions and points-for exactly once. */
export function applySimulatedWeek(simState, scores, weekGames, median = false) {
    for (const [id, score] of Object.entries(scores)) simState[id].fpts += score;
    for (const pair of weekGames) {
        if (pair.length !== 2) continue;
        const [a, b] = pair;
        if (!simState[a] || !simState[b]) continue;
        if (scores[a] > scores[b]) simState[a].wins++;
        else if (scores[b] > scores[a]) simState[b].wins++;
        else { simState[a].wins += 0.5; simState[b].wins += 0.5; }
    }
    if (median) {
        const mid = medianScore(Object.values(scores));
        for (const [id, score] of Object.entries(scores)) simState[id].wins += score > mid ? 1 : score === mid ? 0.5 : 0;
    }
}

/**
 * Pure in-season Monte Carlo: returns { rosterId: playoffAppearances } over
 * `simulations` runs. Deterministic for a given seedString.
 */
export function simulateInSeasonOdds({ teams, processedSchedule, playoffSpots, seedString, simulations = 10000, median = false }) {
    const rng = mulberry32(hashSeed(seedString));
    const results = {};
    teams.forEach(t => { results[t.rosterId] = 0; });

    for (let i = 0; i < simulations; i++) {
        const simState = {};
        teams.forEach(t => {
            simState[t.rosterId] = {
                wins: t.currentWins + (t.currentTies || 0) / 2,
                fpts: t.currentFpts,
                rosterId: t.rosterId,
                tieBreak: rng(),
            };
        });

        processedSchedule.forEach(weekGames => {
            const scores = Object.fromEntries(teams.map(t => [t.rosterId, t.ppg * (1 + VARIANCE_FACTOR * gaussian(rng))]));
            applySimulatedWeek(simState, scores, weekGames, median);
        });

        const sorted = Object.values(simState).sort((a, b) => {
            if (a.wins !== b.wins) return b.wins - a.wins;
            return b.fpts - a.fpts || b.tieBreak - a.tieBreak;
        });

        for (let k = 0; k < playoffSpots; k++) {
            if (sorted[k]) {
                results[sorted[k].rosterId]++;
            }
        }
    }
    return results;
}
