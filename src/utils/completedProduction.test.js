import { describe, it, expect } from 'vitest';
import { completedProduction } from './completedStandings';
import { assignLineup } from './lineupAssignment';

const players = { a: { position: 'QB' }, b: { position: 'QB' }, c: { position: 'QB' } };
const side = (roster_id, matchup_id, points, bench) => ({
    roster_id, matchup_id, points, players: ['a', 'b'], players_points: { a: points, b: bench },
});
const rosters = [{ roster_id: 1 }, { roster_id: 2 }];
const weeks = {
    13: [side(1, 1, 100, 120), side(2, 1, 90, 80)],
    14: [side(1, 1, 80, 70), side(2, 1, 60, 50)],
    15: [side(1, null, 200, 210), side(2, null, 10, 5)],
};

describe('completedProduction', () => {
    it('counts regular-season weeks only, so a playoff bye cannot inflate Max PF', () => {
        const [one] = completedProduction(rosters, weeks, ['QB', 'BN'], players, assignLineup, 15);
        expect(one.maxPoints).toBe(200); // 120 + 80
        expect(one.maxPpg).toBe(100);
    });
    it('averages Max PF over the weeks it counted, not only the paired ones', () => {
        const [one] = completedProduction(rosters, { 13: weeks[13], 14: [side(1, null, 80, 70), side(2, null, 60, 50)] }, ['QB', 'BN'], players, assignLineup, 15);
        expect(one.maxPoints).toBe(200);
        expect(one.maxPpg).toBe(100);
    });
});
