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
const STATS = (season, week) => `https://api.sleeper.app/v1/stats/nfl/regular/${season}/${week}`;

// Every regular season since 2021 is 18 weeks. A week not played yet comes back
// as {}, so asking for all of them costs a cheap empty response, not an error.
const WEEKS = 18;
const SEASON = /^\d{4}$/;

/** The ids of players credited with a game. */
export function playedIn(stats) {
    return Object.keys(stats || {}).filter(pid => stats[pid]?.gp);
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const { season } = req.query || {};
    if (!SEASON.test(String(season))) return res.status(400).json({ error: 'Missing or invalid required fields' });
    try {
        const weeks = {};
        await Promise.all(Array.from({ length: WEEKS }, (_, i) => i + 1).map(async week => {
            const upstream = await fetch(STATS(season, week));
            if (!upstream.ok) throw new Error(`sleeper ${upstream.status} on week ${week}`);
            const played = playedIn(await upstream.json());
            // An empty week is omitted rather than sent as [], so the client can
            // tell "not played yet" from "nobody played", and treat the first as
            // unknown instead of as everyone being absent.
            if (played.length) weeks[week] = played;
        }));
        // Past weeks never change; the current one fills in as games finish.
        res.setHeader('Cache-Control', 'public, s-maxage=10800, stale-while-revalidate=86400');
        return res.status(200).json({ season: String(season), weeks });
    } catch (err) {
        console.error('[participation] request failed:', err?.message);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: 'Participation data is temporarily unavailable.' });
    }
}
