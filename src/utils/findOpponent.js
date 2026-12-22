/**
 * The other side of a head-to-head, or null when there isn't one.
 *
 * Sleeper gives teams on a bye, eliminated teams and weeks that are not paired
 * yet a null matchup_id, so an unguarded lookup pairs any two of them.
 */
export function findOpponent(matchups, mine) {
    if (!Array.isArray(matchups) || mine?.matchup_id == null) return null;
    return matchups.find(m => m.matchup_id === mine.matchup_id && m.roster_id !== mine.roster_id) || null;
}

/** Why a team has no opponent: nobody is paired yet, or just this team isn't. */
export const noOpponentLabel = matchups =>
    (matchups || []).every(m => m.matchup_id == null) ? 'Matchups not set yet' : 'No opponent this week';

/** Every scored meeting between two rosters in one season, in week order. */
export const headToHeadGames = (weeks, myId, oppId) => {
    if (!weeks || myId == null || oppId == null) return [];
    return Object.entries(weeks).flatMap(([wk, ms]) => {
        const me = (ms || []).find((m) => m.roster_id === myId);
        const opp = findOpponent(ms, me);
        if (opp?.roster_id !== oppId || (!me.points && !opp.points)) return [];
        return [{ week: Number(wk), me: me.points || 0, opp: opp.points || 0 }];
    }).sort((a, b) => a.week - b.week);
};
