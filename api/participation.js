// Which players actually appeared in an NFL game each week.
//
// The weekly injury report cannot answer this. A player placed on injured
// reserve stops being filed on it at all, so the weeks he spends there read as
// "nothing reported" — indistinguishable from healthy. A baseline built from
// those weeks averages in zeros the player was never available to score, which
// deflates exactly the stars whose absence cost the most: measured against this
// league's 2026 rosters, 294 of 1,577 apparently-healthy weeks were weeks the
// player never suited up, and 48 players' baselines moved by a point a game or
// more once they were dropped.
//
// Sleeper's weekly stats carry `gp`, which is the only reliable participation
// flag in them: a player can have a stats entry for a week he did not play
// (840 of week 4's 2,386 entries had no gp), so the entry's presence proves
// nothing on its own.
//
// Proxied rather than fetched in the browser for the payload: 18 weekly dumps
// are ~20 MB upstream, and the ids of those who played are ~17 KB gzipped.
import { onlyParams, validSeason } from './_query.js';

const STATS = (season, week) => `https://api.sleeper.app/v1/stats/nfl/regular/${season}/${week}`;

// Every regular season since 2021 is 18 weeks. A week not played yet comes back
// as {}, so asking for all of them costs a cheap empty response, not an error.
const WEEKS = 18;

/** The ids of players credited with a game. */
export function playedIn(stats) {
    return Object.keys(stats || {}).filter(pid => stats[pid]?.gp);
}

// `gp` says a player took the field; it does not say he stayed on it. A man who
// starts, is hurt on the opening drive and is helped off has a full stat line, a
// `gp` of 1 and a near-empty score, and the weekly report says nothing, because
// he was not listed before kickoff and the injury happened after it. That week
// then reads as a healthy game and its score goes into his healthy average: the
// exact error injured reserve used to cause, by the opposite route.
//
// Offensive snaps are the measurable part. `off_snp` against `tm_off_snp` gives
// the share of his team's offensive plays a player was on the field for, and it
// is carried for 95-100% of rostered QB, RB, WR and TE weeks. Kickers and
// defences take no offensive snaps and are simply never flagged.
//
// The test is against the player's OWN usual share, never an absolute one: a
// rotational back at 20% of snaps every week is being used normally, while an
// every-down receiver at 20% for one week left the field. Flagged weeks ran at
// ~12 times the rate of an injury-report entry the following week against
// unflagged ones (10% against 0.8% across this league's 2026 rosters), which is
// the only independent check available, the report being silent by definition
// on an injury that happened during the game.
// Three, not four: the median of three is still the middle value, so one short
// outing cannot drag it, and a man hurt in his third game is precisely the one
// this is for. Two would make the median an average of both and let the bad
// week move the standard it is judged against.
const MIN_SNAP_WEEKS = 3;
const REGULAR_SHARE = 0.5;
const LEFT_EARLY_SHARE = 0.4;

/** The share of his team's offensive plays a player was on the field for, or
 * null where the week carries no snap counts. */
export function snapShare(line) {
    const played = line?.off_snp;
    const team = line?.tm_off_snp;
    return Number.isFinite(played) && Number.isFinite(team) && team > 0 ? played / team : null;
}

const middle = values => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = sorted.length / 2;
    return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Per week, the ids of players who took the field for a small fraction of
 * their own usual share of their team's offensive snaps.
 *
 * The median is taken over every week the player has snap counts for, flagged
 * weeks included: it is the robust centre of his season, so one or two short
 * outings cannot drag the standard they are judged against down to meet them.
 * A player needs MIN_SNAP_WEEKS of them before any week of his is judged, and
 * only players whose usual share is a real workload are judged at all. */
export function leftEarlyIn(statsByWeek) {
    const shares = new Map();
    for (const [week, stats] of Object.entries(statsByWeek || {})) {
        for (const [pid, line] of Object.entries(stats || {})) {
            if (!line?.gp) continue;
            const share = snapShare(line);
            if (share == null) continue;
            if (!shares.has(pid)) shares.set(pid, new Map());
            shares.get(pid).set(week, share);
        }
    }
    const weeks = {};
    for (const [pid, byWeek] of shares) {
        if (byWeek.size < MIN_SNAP_WEEKS) continue;
        const usual = middle([...byWeek.values()]);
        if (usual < REGULAR_SHARE) continue;
        for (const [week, share] of byWeek) {
            if (share >= LEFT_EARLY_SHARE * usual) continue;
            weeks[week] = weeks[week] || [];
            weeks[week].push(pid);
        }
    }
    return weeks;
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const { season } = req.query || {};
    if (!onlyParams(req.query, ['season']) || !validSeason(season)) return res.status(400).json({ error: 'Missing or invalid required fields' });
    try {
        const weeks = {};
        const statsByWeek = {};
        await Promise.all(Array.from({ length: WEEKS }, (_, i) => i + 1).map(async week => {
            const upstream = await fetch(STATS(season, week));
            if (!upstream.ok) throw new Error(`sleeper ${upstream.status} on week ${week}`);
            const stats = await upstream.json();
            const played = playedIn(stats);
            // An empty week is omitted rather than sent as [], so the client can
            // tell "not played yet" from "nobody played", and treat the first as
            // unknown instead of as everyone being absent.
            if (played.length) {
                weeks[week] = played;
                statsByWeek[week] = stats;
            }
        }));
        // Needs the whole season at once for each player's usual share, so it
        // is computed here rather than sent as 18 weeks of snap counts.
        const leftEarly = leftEarlyIn(statsByWeek);
        // Past weeks never change; the current one fills in as games finish.
        res.setHeader('Cache-Control', 'public, s-maxage=10800, stale-while-revalidate=86400');
        return res.status(200).json({ season: String(season), weeks, leftEarly });
    } catch (err) {
        console.error('[participation] request failed:', err?.message);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: 'Participation data is temporarily unavailable.' });
    }
}
