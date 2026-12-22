import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import handler, { parseCsv, trimReport } from './injury-report.js';

const HEADER = 'season,season_type,game_type,team,week,gsis_id,position,full_name,first_name,last_name,'
    + 'report_primary_injury,report_secondary_injury,report_status,practice_primary_injury,practice_secondary_injury,practice_status';
const row = ({ type = 'REG', week = 5, id = '00-0001', pos = 'WR', name = 'Real Player',
    injury = 'Knee', status = 'Out', practice = 'Did Not Participate In Practice' } = {}) =>
    `2026,${type},REG,BAL,${week},${id},${pos},${name},A,B,${injury},,${status},,,${practice}`;

function fakeWorld({ status = 200, body = [HEADER, row()].join('\n'), lastModified = 'Tue, 08 Dec 2026 07:01:07 GMT' } = {}) {
    const fetchImpl = vi.fn(async () => ({
        ok: status >= 200 && status < 300,
        status,
        text: async () => body,
        headers: { get: name => (name === 'last-modified' ? lastModified : null) },
    }));
    vi.stubGlobal('fetch', fetchImpl);
    return { fetchImpl };
}
const response = () => ({
    statusCode: 200, body: null, headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
});
const get = async (query = { season: '2026' }) => {
    const res = response();
    await handler({ method: 'GET', query, headers: {} }, res);
    return res;
};

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('parseCsv', () => {
    it('keeps a quoted comma inside a field, which report_primary_injury contains', () => {
        const rows = parseCsv('a,b,c\n1,"Knee, Ankle",3\n');
        expect(rows).toEqual([{ a: '1', b: 'Knee, Ankle', c: '3' }]);
    });
    it('unescapes doubled quotes and tolerates CRLF and a trailing newline', () => {
        expect(parseCsv('a\r\n"say ""hi"""\r\n')).toEqual([{ a: 'say "hi"' }]);
    });
    it('fills missing trailing cells rather than dropping the column', () => {
        expect(parseCsv('a,b\n1\n')).toEqual([{ a: '1', b: '' }]);
    });
});

describe('trimReport', () => {
    const only = body => trimReport(parseCsv([HEADER, body].join('\n')));
    it('indexes a designated player by week and gsis id', () => {
        expect(only(row())).toEqual({ 5: { '00-0001': ['Real Player', 'WR', 'BAL', 'Out', 'Knee', 'Did Not Participate In Practice'] } });
    });
    it('drops rows with no game designation, keeping only Out/Doubtful/Questionable', () => {
        expect(only(row({ status: '' }))).toEqual({});
        expect(only(row({ status: 'Questionable' }))[5]['00-0001'][3]).toBe('Questionable');
        expect(only(row({ status: 'Doubtful' }))[5]['00-0001'][3]).toBe('Doubtful');
    });
    it('drops positions that are never on a fantasy roster', () => {
        expect(only(row({ pos: 'LB' }))).toEqual({});
        expect(only(row({ pos: 'T' }))).toEqual({});
    });
    it('drops postseason rows so week numbers stay unambiguous', () => {
        expect(only(row({ type: 'POST' }))).toEqual({});
    });
    it('drops a row with no gsis id, which cannot be joined to a player', () => {
        expect(only(row({ id: '' }))).toEqual({});
    });
    it('tolerates an absent body part and practice status', () => {
        expect(only(row({ injury: '', practice: '' }))[5]['00-0001']).toEqual(['Real Player', 'WR', 'BAL', 'Out', '', '']);
    });
});

describe('GET the report', () => {
    it('returns the trimmed report with its upstream date and a CDN cache header', async () => {
        fakeWorld();
        const res = await get();
        expect(res.statusCode).toBe(200);
        expect(res.body.season).toBe('2026');
        expect(res.body.updated).toBe('Tue, 08 Dec 2026 07:01:07 GMT');
        expect(res.body.weeks[5]['00-0001'][0]).toBe('Real Player');
        expect(res.headers['Cache-Control']).toContain('s-maxage=10800');
    });
    it('requests the season nflverse release that was asked for', async () => {
        const world = fakeWorld();
        await get({ season: '2025' });
        expect(String(world.fetchImpl.mock.calls[0][0])).toContain('injuries_2025.csv');
    });
    it('rejects a malformed season instead of fetching', async () => {
        const world = fakeWorld();
        for (const season of [undefined, 'abcd', '26', '2026; DROP']) {
            expect((await get({ season })).statusCode).toBe(400);
        }
        expect(world.fetchImpl).not.toHaveBeenCalled();
    });
    it('rejects a non-GET method', async () => {
        fakeWorld();
        const res = response();
        await handler({ method: 'POST', query: {}, headers: {} }, res);
        expect(res.statusCode).toBe(405);
    });
    it('treats an unpublished season as empty rather than an outage', async () => {
        fakeWorld({ status: 404 });
        const res = await get({ season: String(new Date().getFullYear() + 1) });
        expect(res.statusCode).toBe(200);
        expect(res.body.weeks).toEqual({});
        expect(res.headers['Cache-Control']).toContain('s-maxage=3600');
    });
    it('reports an upstream failure as unavailable and refuses to cache it', async () => {
        fakeWorld({ status: 500 });
        const res = await get();
        expect(res.statusCode).toBe(503);
        expect(res.headers['Cache-Control']).toBe('no-store');
    });
});
