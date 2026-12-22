import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shareImage, shareText } from './share';

let phone, clicked;
const fail = name => Object.assign(new Error(name), { name });
beforeEach(() => {
    phone = true; clicked = 0;
    window.matchMedia = () => ({ matches: phone });
    navigator.share = vi.fn().mockResolvedValue();
    navigator.canShare = vi.fn(() => true);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue() } });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => { clicked++; });
    vi.stubGlobal('fetch', vi.fn(async () => ({ blob: async () => new Blob(['x']) })));
});
afterEach(() => { delete navigator.share; delete navigator.canShare; delete window.matchMedia; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('sharing', () => {
    it('uses the share sheet on phones', async () => {
        expect(await shareText('hi')).toBe('');
        expect(navigator.share).toHaveBeenCalledWith({ text: 'hi' });
        await shareImage('data:image/png,', 'a.png');
        expect(clicked).toBe(0);
    });
    it('copies and downloads on a computer', async () => {
        phone = false;
        expect(await shareText('hi')).toMatch(/copied/i);
        await shareImage('data:image/png,', 'a.png');
        expect(clicked).toBe(1); expect(navigator.share).not.toHaveBeenCalled();
    });
    it('does nothing more when the person closes the sheet', async () => {
        navigator.share.mockRejectedValue(fail('AbortError'));
        await shareImage('data:image/png,', 'a.png');
        expect(clicked).toBe(0);
    });
    it('falls back when the phone refuses, or cannot share files', async () => {
        navigator.share.mockRejectedValue(fail('NotAllowedError'));
        await shareImage('data:image/png,', 'a.png');
        navigator.canShare.mockReturnValue(false);
        await shareImage('data:image/png,', 'a.png');
        expect(clicked).toBe(2);
    });
});
