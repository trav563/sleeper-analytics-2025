import { it, expect } from 'vitest';
import { scoreboardInterval } from './useGameLiveDetails';

const final = { statusName: 'STATUS_FINAL' }, live = { statusName: 'STATUS_IN_PROGRESS' };
it('stops polling only once every game is final', () => {
    expect(scoreboardInterval({ BUF: final, KC: final })).toBe(false);
    expect(scoreboardInterval({ BUF: final, KC: live })).toBe(60_000);
    expect(scoreboardInterval({ BUF: final, KC: { statusName: 'STATUS_SCHEDULED' } })).toBe(60_000);
    expect(scoreboardInterval(undefined)).toBe(60_000);
});
