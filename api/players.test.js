import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { trimPlayers } from './players.js';
import { onlyParams, validSeason } from './_query.js';

const player = { player_id: '1', first_name: 'A', last_name: 'B', team: null, status: 'Active', hashtag: '#x', metadata: { rookie_year: '2026', genius_id: '9' } };
const response = () => ({
    statusCode: 200, body: null, headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
});
const get = async (query = {}) => { const res = response(); await handler({ method: 'GET', query }, res); return res; };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('players', () => {
    it('keeps only what the app reads and lifts the rookie year out of metadata', () => {
        expect(trimPlayers({ 1: player })).toEqual({ 1: { player_id: '1', first_name: 'A', last_name: 'B', status: 'Active', rookie_year: '2026' } });
    });
    it('serves the trimmed list with an edge cache', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ 1: player }) })));
        const res = await get();
        expect(res.statusCode).toBe(200);
        expect(res.headers['Cache-Control']).toContain('s-maxage=3600');
    });
    it('refuses cache-busting parameters before fetching anything', async () => {
        const fetchImpl = vi.fn(); vi.stubGlobal('fetch', fetchImpl);
        expect((await get({ cb: '1' })).statusCode).toBe(400);
        expect(fetchImpl).not.toHaveBeenCalled();
    });
    it('does not cache an outage', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
        const res = await get();
        expect([res.statusCode, res.headers['Cache-Control']]).toEqual([503, 'no-store']);
    });
});

describe('query guards', () => {
    it('accepts only named parameters', () => {
        expect(onlyParams({ season: '2026' }, ['season'])).toBe(true);
        expect(onlyParams({ season: '2026', x: '1' }, ['season'])).toBe(false);
    });
    it.each([['2026', true], ['1000', false], ['9999', false], [['2026', '2026'], false], [undefined, false]])('season %s -> %s', (season, ok) => {
        expect(validSeason(season)).toBe(ok);
    });
});
