import { describe, it, expect, afterEach, vi } from 'vitest';
import handler, { playedIn, leftEarlyIn, snapShare } from './participation.js';

// Weeks 1 and 2 played, the rest of the season not yet.
const STATS = {
    1: { '100': { gp: 1, pts_ppr: 18.2 }, '200': { gp: 1, pts_ppr: 0 }, '300': { pts_ppr: 0 } },
    2: { '100': { gp: 1.0, pts_ppr: 12 }, '300': { gp: 1, pts_ppr: 4 } },
};
function fakeWorld({ status = 200, stats = STATS } = {}) {
    const fetchImpl = vi.fn(async url => {
        const week = Number(String(url).split('/').pop());
        return {
            ok: status >= 200 && status < 300,
            status,
            json: async () => stats[week] || {},
        };
    });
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

afterEach(() => { vi.unstubAllGlobals(); });

describe('playedIn', () => {
    it('keeps only the players credited with a game', () => {
        expect(playedIn(STATS[1])).toEqual(['100', '200']);
    });

    it('does not take a stats entry as proof of playing', () => {
        // Sleeper carries an entry for players who did not suit up -- 840 of
        // week 4's 2,386 in 2026 -- so presence alone would be a false positive.
        expect(playedIn({ '300': { pts_ppr: 0 } })).toEqual([]);
    });

    it('survives a missing payload', () => {
        expect(playedIn(null)).toEqual([]);
    });
});

describe('the participation endpoint', () => {
    it('returns the players who played, week by week', async () => {
        fakeWorld();
        const res = await get();
        expect(res.statusCode).toBe(200);
        expect(res.body.season).toBe('2026');
        expect(res.body.weeks[1]).toEqual(['100', '200']);
        expect(res.body.weeks[2]).toEqual(['100', '300']);
    });

    it('omits a week nobody played rather than sending it empty', async () => {
        // An empty list would read as "everyone was absent" and strike every
        // player's baseline for that week.
        fakeWorld();
        const res = await get();
        expect(Object.keys(res.body.weeks)).toEqual(['1', '2']);
    });

    it('asks for the whole regular season', async () => {
        const { fetchImpl } = fakeWorld();
        await get();
        expect(fetchImpl).toHaveBeenCalledTimes(18);
    });

    it('rejects a season that is not a year', async () => {
        fakeWorld();
        expect((await get({ season: 'latest' })).statusCode).toBe(400);
        expect((await get({})).statusCode).toBe(400);
    });

    it('rejects anything but GET', async () => {
        fakeWorld();
        const res = response();
        await handler({ method: 'POST', query: { season: '2026' } }, res);
        expect(res.statusCode).toBe(405);
    });

    it('reports an upstream failure rather than inventing absences', async () => {
        fakeWorld({ status: 500 });
        const res = await get();
        expect(res.statusCode).toBe(503);
        expect(res.headers['Cache-Control']).toBe('no-store');
    });
});

// `gp` says a player took the field, not that he stayed on it. Snap share
// against his own usual share is the measurable part of an injury that happened
// after kickoff, which the weekly report is silent about by definition.
describe('leftEarlyIn', () => {
    const full = { gp: 1, off_snp: 60, tm_off_snp: 60 };
    const season = lines => Object.fromEntries(lines.map((line, i) => [i + 1, { a: line }]));

    it('flags the week a regular took a fraction of his usual snaps', () => {
        const weeks = leftEarlyIn(season([full, full, { gp: 1, off_snp: 2, tm_off_snp: 58 }, full]));
        expect(weeks).toEqual({ 3: ['a'] });
    });

    it('judges a player against his own share, not an absolute one', () => {
        // A rotational back at a fifth of the snaps every week is being used
        // normally; flagging him would call his whole season an injury.
        const steady = { gp: 1, off_snp: 12, tm_off_snp: 60 };
        expect(leftEarlyIn(season([steady, steady, steady, steady]))).toEqual({});
    });

    it('waits for three weeks of snaps before judging any of them', () => {
        const short = { gp: 1, off_snp: 1, tm_off_snp: 60 };
        expect(leftEarlyIn(season([full, short]))).toEqual({});
        expect(leftEarlyIn(season([full, full, short]))).toEqual({ 3: ['a'] });
    });

    it('is not dragged down by the short weeks it is meant to catch', () => {
        // The median is the middle value, so two bad weeks out of five cannot
        // lower the standard they are judged against to meet themselves.
        const short = { gp: 1, off_snp: 3, tm_off_snp: 60 };
        expect(leftEarlyIn(season([full, short, full, short, full]))).toEqual({ 2: ['a'], 4: ['a'] });
    });

    it('ignores weeks with no snap counts and players who never took the field', () => {
        expect(leftEarlyIn(season([full, full, { gp: 1 }, { off_snp: 0, tm_off_snp: 60 }]))).toEqual({});
        expect(snapShare({ off_snp: 5 })).toBeNull();
        expect(snapShare({ off_snp: 5, tm_off_snp: 0 })).toBeNull();
        expect(snapShare({ off_snp: 5, tm_off_snp: 50 })).toBe(0.1);
    });
});
