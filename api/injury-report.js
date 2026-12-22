// The official NFL weekly injury report, which Sleeper's API does not carry:
// /players/nfl is a current-state dump with no week dimension, so a season
// injury history cannot be built from it. nflverse publishes the report as a
// per-season CSV, and scripts/update-bye-weeks.mjs already depends on nflverse
// for schedule data.
//
// Proxied rather than fetched in the browser: the release URL redirects to
// objects.githubusercontent.com, which is not in vercel.json's CSP, and
// trimming here turns a 479 KB CSV into ~6 KB gzipped.
import { onlyParams, validSeason } from './_query.js';

const RELEASE = season =>
    `https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_${season}.csv`;

// Team defenses are not individuals, so they never appear on an injury report.
const FANTASY_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'FB']);
const DESIGNATIONS = new Set(['Out', 'Doubtful', 'Questionable']);

/** RFC 4180 enough for this file: report_primary_injury contains commas. */
export function parseCsv(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"') { field += c; continue; }
            if (text[i + 1] === '"') { field += '"'; i++; continue; }
            quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && text[i + 1] === '\n') i++;
            row.push(field); field = '';
            if (row.length > 1 || row[0] !== '') rows.push(row);
            row = [];
        } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const header = rows.shift() || [];
    return rows.map(cells => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])));
}

/** week -> gsis_id -> [name, position, team, designation, injury, practice].
 * The team is that week's, not today's, so a mid-season trade does not
 * mis-attribute a bye week to the wrong schedule. */
export function trimReport(records) {
    const weeks = {};
    for (const r of records) {
        if (r.season_type !== 'REG' || !FANTASY_POSITIONS.has(r.position)) continue;
        if (!DESIGNATIONS.has(r.report_status) || !r.gsis_id) continue;
        (weeks[r.week] ||= {})[r.gsis_id] = [
            r.full_name, r.position, r.team, r.report_status,
            r.report_primary_injury || '', r.practice_status || '',
        ];
    }
    return weeks;
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const { season } = req.query || {};
    if (!onlyParams(req.query, ['season']) || !validSeason(season)) return res.status(400).json({ error: 'Missing or invalid required fields' });
    try {
        const upstream = await fetch(RELEASE(season));
        // A season nflverse has not published yet is empty, not an outage.
        if (upstream.status === 404) {
            res.setHeader('Cache-Control', 'public, s-maxage=3600');
            return res.status(200).json({ season: String(season), updated: null, weeks: {} });
        }
        if (!upstream.ok) throw new Error(`nflverse ${upstream.status}`);
        const weeks = trimReport(parseCsv(await upstream.text()));
        // The report changes at most daily, and past weeks never change.
        res.setHeader('Cache-Control', 'public, s-maxage=10800, stale-while-revalidate=86400');
        return res.status(200).json({
            season: String(season),
            updated: upstream.headers.get('last-modified') || null,
            weeks,
        });
    } catch (err) {
        console.error('[injury-report] request failed:', err?.message);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: 'The injury report is temporarily unavailable.' });
    }
}
