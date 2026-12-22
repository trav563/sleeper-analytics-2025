// Sleeper's player list, cut to the fields the app reads. The original is
// 14.7 MB of JSON (~2 MB compressed) and nothing useful renders without it, so
// on a phone it was most of the first load.
import { onlyParams } from './_query.js';

const FIELDS = [
    'player_id', 'first_name', 'last_name', 'full_name', 'position', 'fantasy_positions', 'team', 'status',
    'injury_status', 'age', 'years_exp', 'number', 'gsis_id', 'search_rank', 'active',
];

export function trimPlayers(players) {
    return Object.fromEntries(Object.entries(players).map(([id, player]) => {
        const kept = {};
        for (const field of FIELDS) if (player[field] != null) kept[field] = player[field];
        if (player.metadata?.rookie_year) kept.rookie_year = player.metadata.rookie_year;
        return [id, kept];
    }));
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    if (!onlyParams(req.query, [])) return res.status(400).json({ error: 'Unknown parameter' });
    try {
        const upstream = await fetch('https://api.sleeper.app/v1/players/nfl');
        if (!upstream.ok) throw new Error(`sleeper ${upstream.status}`);
        const players = trimPlayers(await upstream.json());
        // Injury status lives in here, so refresh hourly at the edge, not daily.
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        return res.status(200).json(players);
    } catch (err) {
        console.error('[players] request failed:', err?.message);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: 'The player list is temporarily unavailable.' });
    }
}
