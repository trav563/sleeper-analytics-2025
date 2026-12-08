import { describe, it, expect } from 'vitest';
import { summarizeInjuryImpact, MIN_BASELINE_GAMES } from './injuryImpact';

const players = {
    star: { full_name: 'Star Back', position: 'RB', team: 'BAL', gsis_id: '00-0001' },
    sub: { full_name: 'Bench Back', position: 'RB', team: 'NYJ', gsis_id: '00-0002' },
    qb: { full_name: 'Fine Passer', position: 'QB', team: 'BUF', gsis_id: '00-0003' },
};
const OUT = ['Star Back', 'RB', 'BAL', 'Out', 'Knee', 'Did Not Participate In Practice'];
const rosters = [{ roster_id: 1 }, { roster_id: 2 }];

/** `script` maps week -> { starters, points, designated, opp }. */
function world(script, { marketValues } = {}) {
    const seasonMatchups = {}, injuriesByWeek = {};
    for (const [week, spec] of Object.entries(script)) {
        seasonMatchups[week] = [
            { roster_id: 1, matchup_id: 1, points: spec.points ?? 100, starters: spec.starters ?? ['star'], players: ['star', 'sub', 'qb'], players_points: spec.playerPoints ?? {} },
            { roster_id: 2, matchup_id: 1, points: spec.opp ?? 90, starters: ['qb'], players: ['qb'], players_points: { qb: spec.opp ?? 90 } },
        ];
        if (spec.designated) injuriesByWeek[week] = { '00-0001': OUT };
    }
    return summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: '2026', marketValues });
}

/** n healthy weeks at a flat score, then the listed out weeks. */
const season = ({ healthy = MIN_BASELINE_GAMES, healthyScore = 20, outWeeks = [], starters = ['star'], outPoints = {}, opp = 90, points = 100 } = {}) => {
    const script = {};
    let week = 1;
    for (let i = 0; i < healthy; i++, week++) script[week] = { playerPoints: { star: healthyScore, sub: 3 }, starters: ['star'], points, opp };
    for (const spec of outWeeks) script[week++] = { designated: true, starters, playerPoints: { star: 0, sub: 3, ...outPoints }, ...spec };
    return script;
};

describe('exact counts', () => {
    it('counts out weeks, affected players and starting a player who was ruled out', () => {
        const { byRoster } = world(season({ outWeeks: [{}], starters: ['star'] }));
        expect(byRoster[1]).toMatchObject({ playersAffected: 1, outWeeks: 1, designatedWeeks: 1, starterWeeksLost: 1 });
    });
    it('does not count a benched out player as a starter-week lost', () => {
        const { byRoster } = world(season({ outWeeks: [{}], starters: ['sub'] }));
        expect(byRoster[1]).toMatchObject({ outWeeks: 1, starterWeeksLost: 0 });
    });
    it('reports nothing for a roster the report never touched', () => {
        const { byRoster } = world(season({ healthy: 3 }));
        expect(byRoster[2]).toMatchObject({ playersAffected: 0, outWeeks: 0, productionLost: 0, gamesSwung: [] });
    });
});

describe('baseline discipline', () => {
    it('refuses a baseline below the minimum sample and contributes no points', () => {
        const { byRoster } = world(season({ healthy: MIN_BASELINE_GAMES - 1, outWeeks: [{}] }));
        expect(byRoster[1].productionLost).toBe(0);
        expect(byRoster[1].baselinesSkipped).toBe(1);
        expect(byRoster[1].players[0].baseline).toBeNull();
    });
    it('computes a baseline at exactly the minimum sample', () => {
        const { byRoster } = world(season({ healthy: MIN_BASELINE_GAMES, outWeeks: [{}] }));
        expect(byRoster[1].players[0].baselineGames).toBe(MIN_BASELINE_GAMES);
        expect(byRoster[1].players[0].baseline).toBe(20);
    });
    it('excludes the out weeks from the baseline, so zeros cannot drag it down', () => {
        const low = world(season({ healthy: MIN_BASELINE_GAMES, healthyScore: 20, outWeeks: [{}, {}, {}] }));
        expect(low.byRoster[1].players[0].baseline).toBe(20);
    });
});

describe('production lost', () => {
    it('charges the full baseline when the out player was started and scored nothing', () => {
        const { byRoster } = world(season({ outWeeks: [{}], starters: ['star'] }));
        expect(byRoster[1].productionLost).toBe(20);
    });
    it('credits what the replacement actually scored when the out player was benched', () => {
        const { byRoster } = world(season({ outWeeks: [{}], starters: ['sub'], outPoints: { sub: 8 } }));
        expect(byRoster[1].productionLost).toBe(12); // 20 baseline - 8 from the fill-in
    });
    it('never records a negative loss when the replacement outscored the baseline', () => {
        const { byRoster } = world(season({ outWeeks: [{}], starters: ['sub'], outPoints: { sub: 40 } }));
        expect(byRoster[1].productionLost).toBe(0);
    });
    it('ignores a week nobody played', () => {
        const script = season({ outWeeks: [{}], starters: ['star'] });
        const lastWeek = Math.max(...Object.keys(script).map(Number));
        script[lastWeek].points = 0; script[lastWeek].opp = 0;
        expect(world(script).byRoster[1].productionLost).toBe(0);
    });
});

describe('games swung', () => {
    it('flags a loss by less than the production lost', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 95, opp: 100 }], starters: ['star'] }));
        expect(byRoster[1].gamesSwung).toEqual([{ week: MIN_BASELINE_GAMES + 1, margin: 5, lost: 20 }]);
    });
    it('never fires on a win, however much was lost', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 120, opp: 100 }], starters: ['star'] }));
        expect(byRoster[1].gamesSwung).toEqual([]);
    });
    it('does not flag a loss by more than the production lost', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 60, opp: 100 }], starters: ['star'] }));
        expect(byRoster[1].gamesSwung).toEqual([]);
    });
});

describe('league ranking', () => {
    it('ranks the most-injured roster first and reports the median', () => {
        const seasonMatchups = {}, injuriesByWeek = {};
        for (let week = 1; week <= 3; week++) {
            seasonMatchups[week] = [
                { roster_id: 1, matchup_id: 1, points: 100, starters: ['star'], players: ['star'], players_points: { star: 10 } },
                { roster_id: 2, matchup_id: 1, points: 90, starters: ['qb'], players: ['qb'], players_points: { qb: 9 } },
            ];
            if (week > 1) injuriesByWeek[week] = { '00-0001': OUT };
        }
        const { ranked, byRoster, medianOutWeeks } = summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: '2026' });
        expect(ranked[0].rosterId).toBe(1);
        expect(byRoster[1].rank).toBe(1);
        expect(byRoster[2].rank).toBe(2);
        expect(medianOutWeeks).toBe(1);
    });
    it('weights out weeks by market value so a star outweighs a bench player', () => {
        const cheap = world(season({ outWeeks: [{}] }), { marketValues: { star: 100 } });
        const rich = world(season({ outWeeks: [{}] }), { marketValues: { star: 9000 } });
        expect(cheap.byRoster[1].valueWeightedOutWeeks).toBe(100);
        expect(rich.byRoster[1].valueWeightedOutWeeks).toBe(9000);
    });
    it('leaves the weighting at zero when no market value is known', () => {
        expect(world(season({ outWeeks: [{}] })).byRoster[1].valueWeightedOutWeeks).toBe(0);
    });
});
