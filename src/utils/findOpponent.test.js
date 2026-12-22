import { describe, it, expect } from 'vitest';
import { findOpponent, noOpponentLabel } from './findOpponent';

const row = (roster_id, matchup_id) => ({ roster_id, matchup_id, points: roster_id * 10 });

describe('findOpponent', () => {
    it('returns the other side of a real pairing', () => {
        const week = [row(1, 7), row(2, 8), row(3, 7)];
        expect(findOpponent(week, week[0])).toBe(week[2]);
    });
    it('never pairs two teams that are both on a bye', () => {
        const week = [row(1, null), row(2, 8), row(3, null), row(4, 8)];
        expect(findOpponent(week, week[0])).toBeNull();
    });
    it('returns null for a week with no pairings, or no data', () => {
        const week = [row(1, null), row(2, undefined)];
        expect(findOpponent(week, week[0])).toBeNull();
        expect(findOpponent(week, week[1])).toBeNull();
        expect(findOpponent(null, week[0])).toBeNull();
        expect(findOpponent(week, undefined)).toBeNull();
    });
    it('explains an unpaired week differently from one idle team', () => {
        expect(noOpponentLabel([row(1, null), row(2, null)])).toBe('Matchups not set yet');
        expect(noOpponentLabel([row(1, null), row(2, 1), row(3, 1)])).toBe('No opponent this week');
    });
});
