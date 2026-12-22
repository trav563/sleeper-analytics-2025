import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNFLPlayers } from './sleeper';

const cache = vi.hoisted(() => ({ entry: null, written: null }));
vi.mock('./playersCache', () => ({ readPlayersCache: async () => cache.entry, writePlayersCache: data => { cache.written = data; } }));
const reply = (body, ok = true) => ({ ok, status: ok ? 200 : 503, headers: { get: () => null }, json: async () => body });

beforeEach(() => { cache.entry = cache.written = null; });
afterEach(() => vi.unstubAllGlobals());

describe('fetchNFLPlayers', () => {
    it('uses a fresh copy without any download', async () => {
        const fetchImpl = vi.fn(); vi.stubGlobal('fetch', fetchImpl);
        cache.entry = { data: { a: 1 }, fresh: true };
        expect(await fetchNFLPlayers()).toEqual({ a: 1 });
        expect(fetchImpl).not.toHaveBeenCalled();
    });
    it('shows an older copy at once, then hands over the new one', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => reply({ a: 2 })));
        cache.entry = { data: { a: 1 }, fresh: false };
        const fresh = vi.fn();
        expect(await fetchNFLPlayers(fresh)).toEqual({ a: 1 });
        await vi.waitFor(() => expect(fresh).toHaveBeenCalledWith({ a: 2 }));
        expect(cache.written).toEqual({ a: 2 });
    });
    it('falls back to Sleeper when our copy is unavailable', async () => {
        const fetchImpl = vi.fn(async url => String(url).startsWith('/api/') ? reply(null, false) : reply({ a: 3 }));
        vi.stubGlobal('fetch', fetchImpl);
        expect(await fetchNFLPlayers()).toEqual({ a: 3 });
        expect(fetchImpl.mock.calls[1][0]).toContain('api.sleeper.app/v1/players/nfl');
    });
});
