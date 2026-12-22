import { it, expect } from 'vitest';
import { withScoreOverrides } from './matchupScores';

it('uses the commissioner’s score when there is one, including zero', () => {
    const rows = [{ roster_id: 1, points: 100, custom_points: 0 }, { roster_id: 2, points: 90, custom_points: null }, { roster_id: 3, points: 80 }];
    expect(withScoreOverrides(rows).map(m => m.points)).toEqual([0, 90, 80]);
    expect(withScoreOverrides(null)).toBeNull();
});
