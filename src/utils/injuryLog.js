// Joins the official weekly injury report (api/injury-report.js) to one
// fantasy roster's week-by-week membership, producing the per-player season
// log the team page renders.
//
// Two facts shape this file:
//   - matchups[week].players INCLUDES reserve and taxi (see leagueMath.js), so
//     roster membership never implies availability. Availability comes only
//     from the report's designation.
//   - The report is keyed by gsis_id, which only ~a third of Sleeper's player
//     records carry. Matching falls back to name + position, which lifts
//     coverage of designated fantasy players to ~96%.
//   - A player on injured reserve drops off the report entirely, so his weeks
//     there carry no designation at all. api/participation.js supplies who
//     actually appeared in a game, which is the only way to tell those weeks
//     from healthy ones.
//   - A player hurt during a game is not on that week's report either: he was
//     fit at kickoff. api/participation.js also supplies who left the field
//     early, by their own usual share of their team's offensive snaps.
import { getByeTeams } from './nflData.js';

/** A week's cell for one player. Order matters: the first match wins. */
export const CELL = {
    OFF_ROSTER: 'off-roster',     // not on this roster that week
    OUT: 'out',
    DOUBTFUL: 'doubtful',
    QUESTIONABLE: 'questionable',
    PRODUCED: 'produced',          // designated, but scored — so they played
    BYE: 'bye',
    NO_GAME: 'no-game',            // nothing reported, but never took the field
    LEFT_EARLY: 'left-early',      // took the field, then a fraction of his usual snaps
    CLEAR: 'clear',                // the report listed nothing. Not proof of health.
};
const DESIGNATION_CELL = { Out: CELL.OUT, Doubtful: CELL.DOUBTFUL, Questionable: CELL.QUESTIONABLE };

const norm = value => String(value || '').toLowerCase().replace(/[^a-z]/g, '');
const nameKey = (name, position) => `${norm(name)}|${position || ''}`;

/** Name+position index for one week. A duplicate key resolves to nothing
 * rather than to a guess. */
function nameIndex(entries) {
    const index = new Map();
    for (const [gsis, row] of Object.entries(entries)) {
        const key = nameKey(row[0], row[1]);
        index.set(key, index.has(key) ? null : gsis);
    }
    return index;
}

function lookup(entries, index, player) {
    if (!player) return null;
    if (player.gsis_id && entries[player.gsis_id]) return entries[player.gsis_id];
    const gsis = index.get(nameKey(player.full_name, player.position));
    return gsis ? entries[gsis] : null;
}

/**
 * @returns {{ weeks: number[], rows: Array, byesKnown: boolean }} rows carry one
 *   entry per player who was designated at least once while on this roster or
 *   seen leaving a game early,
 *   worst weeks first. byesKnown is false when this season's bye weeks are not
 *   in byeWeeks.json, which makes a bye indistinguishable from a scoreless week.
 */
export function buildInjuryLog({ seasonMatchups, injuriesByWeek, rosterId, players, season, participationByWeek, leftEarlyByWeek }) {
    const weeks = Object.keys(seasonMatchups || {}).map(Number).filter(Boolean).sort((a, b) => a - b);
    const id = Number(rosterId);
    if (!weeks.length || !id) return { weeks: [], rows: [], byesKnown: false };

    // getByeTeams returns null for a season byeWeeks.json does not cover. A bye
    // would then look like an ordinary scoreless week, so callers are told
    // rather than quietly handed a baseline with a non-game averaged into it.
    const byesKnown = getByeTeams(season, weeks[0]) !== null;

    // Per-week view of this roster, resolved once: the second pass needs every
    // week of a player first designated in week 10, not just weeks 10 onward.

    const scan = weeks.map(week => {
        const matchup = (seasonMatchups[week] || []).find(m => m.roster_id === id);
        if (!matchup) return null;
        const entries = injuriesByWeek?.[week] || {};
        const index = nameIndex(entries);
        // Absent for a week with no participation data means unknown, not that
        // nobody played: a week still to come must not strike anyone's baseline.
        const appearances = participationByWeek?.[week];
        const shortened = leftEarlyByWeek?.[week];
        const byeTeams = getByeTeams(season, week);
        const starters = new Set((matchup.starters || []).filter(pid => pid && pid !== '0'));
        const seen = new Map();
        for (const pid of matchup.players || []) {
            const player = players?.[pid];
            const row = lookup(entries, index, player);
            const points = matchup.players_points?.[pid];
            seen.set(pid, {
                row,
                designation: row?.[3] || null,
                // Points prove participation; zero does not disprove it.
                scored: Number.isFinite(points) && points > 0,
                // Points are proof in their own right, whatever the stats say.
                appeared: appearances ? appearances.has(pid) || points > 0 : null,
                points: Number.isFinite(points) ? points : null,
                started: starters.has(pid),
                leftEarly: shortened ? shortened.has(pid) : false,
                onBye: byeTeams ? byeTeams.includes(row?.[2] || player?.team) : false,
            });
        }
        return { week, seen };
    }).filter(Boolean);

    // Everyone the season touched. Keeping this to the report alone reinstated
    // the blind spot one level up, and it was the worse half of the bug: a man
    // hurt during a game and then placed on injured reserve is never listed for
    // either, so a starting back could miss ten straight weeks and never reach
    // this list at all. Three signals, any of which opens a row:
    //   - the report named him;
    //   - he left a game early (see api/participation.js);
    //   - he played at some point and then, still on this roster, stopped.
    // The last needs both halves. "Never appeared" on its own is a stashed
    // rookie or a man off an NFL roster, not an injury, and counting him would
    // hand every taxi squad a full season of absences.
    const appearedOnce = new Set(), missedOnce = new Set(), affected = new Set();
    for (const { seen } of scan) {
        for (const [pid, fact] of seen) {
            if (fact.designation || fact.leftEarly) affected.add(pid);
            if (fact.appeared === true) appearedOnce.add(pid);
            if (fact.appeared === false) missedOnce.add(pid);
        }
    }
    for (const pid of missedOnce) if (appearedOnce.has(pid)) affected.add(pid);
    if (!affected.size) return { weeks, rows: [], byesKnown };

    const byPlayer = new Map();
    for (const { week, seen } of scan) {
        for (const pid of affected) {
            const fact = seen.get(pid);
            const player = players?.[pid];
            const existing = byPlayer.get(pid) || {
                pid,
                name: player?.full_name || 'Unknown player',
                position: player?.position || '',
                team: player?.team || '',
                weeks: {},
                outWeeks: 0, doubtfulWeeks: 0, questionableWeeks: 0,
                startedWhileOut: 0, producedWhileDesignated: 0,
            };
            byPlayer.set(pid, existing);
            if (!fact) { existing.weeks[week] = { cell: CELL.OFF_ROSTER }; continue; }

            const { designation, scored, points, started, onBye, appeared, leftEarly, row } = fact;
            let cell = CELL.CLEAR;
            if (designation) cell = scored ? CELL.PRODUCED : DESIGNATION_CELL[designation];
            else if (onBye) cell = CELL.BYE;
            // Last, because a designation or a bye already explains the week.
            // What is left is a week the report said nothing about and the
            // player sat out anyway — injured reserve, almost always.
            else if (appeared === false) cell = CELL.NO_GAME;
            // He did take the field, so this is not an absence — but a fraction
            // of his usual snaps is not a healthy game either, and the score it
            // produced is no sample of what he does over a full one.
            else if (leftEarly) cell = CELL.LEFT_EARLY;

            existing.weeks[week] = {
                cell, designation, onBye, appeared, leftEarly,
                injury: row?.[4] || '', practice: row?.[5] || '',
                started, points,
            };
            if (!existing.name || existing.name === 'Unknown player') existing.name = row?.[0] || existing.name;
            if (!existing.position) existing.position = row?.[1] || '';
            // A designation in the player's bye week costs the roster nothing:
            // there was no game to miss. The official report does not list
            // players on bye, so this guards a case the data has never shown
            // rather than one it produces.
            if (designation && !onBye) {
                if (designation === 'Out') existing.outWeeks++;
                if (designation === 'Doubtful') existing.doubtfulWeeks++;
                if (designation === 'Questionable') existing.questionableWeeks++;
                if (designation === 'Out' && started) existing.startedWhileOut++;
                if (scored) existing.producedWhileDesignated++;
            }
        }
    }

    // A chronically Questionable starter who played every week should not
    // outrank a player who actually missed games.
    const rows = [...byPlayer.values()].sort((a, b) =>
        (b.outWeeks - a.outWeeks)
        || ((b.doubtfulWeeks + b.questionableWeeks) - (a.doubtfulWeeks + a.questionableWeeks))
        || a.name.localeCompare(b.name));
    return { weeks, rows, byesKnown };
}

/** Compact week list for a row summary: [5,6,7,9] -> "W5–W7, W9". */
export function formatWeekRanges(weeks) {
    const sorted = [...new Set(weeks)].map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < sorted.length;) {
        let end = i;
        while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
        parts.push(end > i ? `W${sorted[i]}–W${sorted[end]}` : `W${sorted[i]}`);
        i = end + 1;
    }
    return parts.join(', ');
}

/** The weeks a row carried each designation, for the summary line. */
export function designationWeeks(row, designation) {
    return Object.entries(row?.weeks || {})
        .filter(([, cell]) => cell.designation === designation)
        .map(([week]) => Number(week));
}

/** The weeks a row sits in one cell state, for the states the report cannot
 * name: a spell on injured reserve, or a game the player left early. */
export function cellWeeks(row, state) {
    return Object.entries(row?.weeks || {})
        .filter(([, cell]) => cell.cell === state)
        .map(([week]) => Number(week));
}
