import { describe, it, expect } from 'vitest';
import { buildInjuryLog, CELL, formatWeekRanges, designationWeeks } from './injuryLog';
import byeWeeks from '../data/byeWeeks.json';

// 2026 week 5 has real byes in src/data/byeWeeks.json; week 1 has none.
const players = {
    star: { full_name: 'Star Back', position: 'RB', team: 'BAL', gsis_id: '00-0001' },
    nameOnly: { full_name: "De'Von A. Receiver", position: 'WR', team: 'KC' },
    twinA: { full_name: 'Same Name', position: 'TE', team: 'GB' },
    twinB: { full_name: 'Same Name', position: 'TE', team: 'NYJ' },
    healthy: { full_name: 'Fine Guy', position: 'QB', team: 'BUF' },
};
const entry = ({ name = 'Star Back', pos = 'RB', team = 'BAL', status = 'Out',
    injury = 'Knee', practice = 'Did Not Participate In Practice' } = {}) =>
    [name, pos, team, status, injury, practice];

const week = (pids, { starters = [], points = {} } = {}) =>
    [{ roster_id: 1, starters, players: pids, players_points: points }];

const run = args => buildInjuryLog({ rosterId: 1, players, season: '2026', ...args });

describe('buildInjuryLog', () => {
    it('returns nothing without matchups or a roster', () => {
        expect(run({ seasonMatchups: {}, injuriesByWeek: {} })).toEqual({ weeks: [], rows: [], byesKnown: false });
        expect(buildInjuryLog({ seasonMatchups: { 1: week(['star']) }, injuriesByWeek: {}, players })).toEqual({ weeks: [], rows: [], byesKnown: false });
    });

    it('logs a designated player with the body part and practice status', () => {
        const { rows } = run({ seasonMatchups: { 1: week(['star']) }, injuriesByWeek: { 1: { '00-0001': entry() } } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ pid: 'star', name: 'Star Back', position: 'RB', outWeeks: 1 });
        expect(rows[0].weeks[1]).toMatchObject({ cell: CELL.OUT, designation: 'Out', injury: 'Knee' });
    });

    it('omits a player the report never designated', () => {
        const { rows } = run({ seasonMatchups: { 1: week(['star', 'healthy']) }, injuriesByWeek: { 1: { '00-0001': entry() } } });
        expect(rows.map(r => r.pid)).toEqual(['star']);
    });

    it('falls back to name and position when Sleeper has no gsis id', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['nameOnly']) },
            injuriesByWeek: { 1: { '00-0009': entry({ name: 'DeVon A Receiver', pos: 'WR', team: 'KC' }) } },
        });
        expect(rows.map(r => r.pid)).toEqual(['nameOnly']);
    });

    it('refuses to guess when two players share a name and position', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['twinA', 'twinB']) },
            injuriesByWeek: { 1: { a: entry({ name: 'Same Name', pos: 'TE', team: 'GB' }), b: entry({ name: 'Same Name', pos: 'TE', team: 'NYJ' }) } },
        });
        expect(rows).toEqual([]);
    });

    it('covers every week for a player first designated late in the season', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star']), 2: week(['star']), 3: week(['star']) },
            injuriesByWeek: { 3: { '00-0001': entry() } },
        });
        expect(Object.keys(rows[0].weeks)).toEqual(['1', '2', '3']);
        expect(rows[0].weeks[1].cell).toBe(CELL.CLEAR);
        expect(rows[0].weeks[3].cell).toBe(CELL.OUT);
    });

    it('marks weeks the player was not on this roster as off-roster, not healthy', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['healthy']), 2: week(['star', 'healthy']) },
            injuriesByWeek: { 2: { '00-0001': entry() } },
        });
        expect(rows[0].weeks[1]).toEqual({ cell: CELL.OFF_ROSTER });
        expect(rows[0].weeks[2].cell).toBe(CELL.OUT);
    });

    it('treats scoring as proof the designated player played', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star'], { points: { star: 14.2 } }) },
            injuriesByWeek: { 1: { '00-0001': entry({ status: 'Questionable' }) } },
        });
        expect(rows[0].weeks[1].cell).toBe(CELL.PRODUCED);
        expect(rows[0].producedWhileDesignated).toBe(1);
        expect(rows[0].questionableWeeks).toBe(1);
    });

    it('does not read a zero score as proof of absence', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star'], { points: { star: 0 } }) },
            injuriesByWeek: { 1: { '00-0001': entry({ status: 'Questionable' }) } },
        });
        expect(rows[0].weeks[1].cell).toBe(CELL.QUESTIONABLE);
        expect(rows[0].producedWhileDesignated).toBe(0);
    });

    it('counts starting a player who was ruled out', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star'], { starters: ['star'], points: { star: 0 } }) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
        });
        expect(rows[0].startedWhileOut).toBe(1);
        expect(rows[0].weeks[1].started).toBe(true);
    });

    it('shows a bye rather than implying health, and never above a designation', () => {
        const w = Number(Object.entries(byeWeeks['2026']).find(([, teams]) => teams.includes('BAL'))[0]);
        const { rows } = run({
            seasonMatchups: { 1: week(['star']), [w]: week(['star']) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
        });
        expect(rows[0].weeks[w].cell).toBe(CELL.BYE);
        expect(rows[0].weeks[1].cell).toBe(CELL.OUT);
    });

    it('ranks players who missed games above the chronically questionable', () => {
        const matchups = {};
        for (let w = 1; w <= 3; w++) matchups[w] = week(['star', 'nameOnly'], { points: { nameOnly: 9 } });
        const designated = {};
        for (let w = 1; w <= 3; w++) {
            designated[w] = {
                '00-0001': w === 1 ? entry() : entry({ status: 'Questionable' }),
                '00-0009': entry({ name: 'DeVon A Receiver', pos: 'WR', team: 'KC', status: 'Questionable' }),
            };
        }
        const { rows } = run({ seasonMatchups: matchups, injuriesByWeek: designated });
        expect(rows.map(r => r.pid)).toEqual(['star', 'nameOnly']);
    });

    it('marks a week with no designation that the player sat out', () => {
        // A player on injured reserve drops off the report, so his weeks there
        // carry no designation. Painting them as "nothing reported" would read
        // as health and quietly feed zeros into his baseline.
        const { rows } = run({
            seasonMatchups: { 1: week(['star'], { points: { star: 14 } }), 2: week(['star'], { points: { star: 0 } }) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
            participationByWeek: { 1: new Set(['star']), 2: new Set([]) },
        });
        expect(rows[0].weeks[2]).toMatchObject({ cell: CELL.NO_GAME, appeared: false, designation: null });
    });

    it('leaves a week clear when there is no participation data for it', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star']), 2: week(['star']) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
            participationByWeek: { 1: new Set(['star']) },
        });
        expect(rows[0].weeks[2]).toMatchObject({ cell: CELL.CLEAR, appeared: null });
    });

    it('takes points as proof the player appeared', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star'], { points: { star: 12 } }), 2: week(['star'], { points: { star: 9 } }) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
            participationByWeek: { 1: new Set(['star']), 2: new Set([]) },
        });
        expect(rows[0].weeks[2]).toMatchObject({ cell: CELL.CLEAR, appeared: true });
    });

    it('still calls a designated week out, not a week with no game', () => {
        const { rows } = run({
            seasonMatchups: { 1: week(['star']) },
            injuriesByWeek: { 1: { '00-0001': entry() } },
            participationByWeek: { 1: new Set([]) },
        });
        expect(rows[0].weeks[1]).toMatchObject({ cell: CELL.OUT });
        expect(rows[0].outWeeks).toBe(1);
    });

});

describe('formatWeekRanges', () => {
    it('collapses runs and keeps singles', () => {
        expect(formatWeekRanges([5, 6, 7, 9])).toBe('W5–W7, W9');
        expect(formatWeekRanges([3])).toBe('W3');
        expect(formatWeekRanges([])).toBe('');
    });
    it('sorts and de-duplicates before collapsing', () => {
        expect(formatWeekRanges([9, 5, 7, 6, 5])).toBe('W5–W7, W9');
    });
});

describe('designationWeeks', () => {
    it('picks out only the weeks carrying that designation', () => {
        const row = { weeks: { 1: { designation: 'Out' }, 2: { designation: 'Questionable' }, 3: { designation: 'Out' }, 4: { cell: 'clear' } } };
        expect(designationWeeks(row, 'Out')).toEqual([1, 3]);
        expect(designationWeeks(row, 'Questionable')).toEqual([2]);
        expect(designationWeeks(null, 'Out')).toEqual([]);
    });
});
