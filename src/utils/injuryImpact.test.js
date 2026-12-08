import { describe, it, expect } from 'vitest';
import { summarizeInjuryImpact, PROJECTION_GAMES } from './injuryImpact';

// A comfortable healthy sample that still leaves the out weeks clear of
// week 13, which is Star Back's bye in 2026.
const HEALTHY = 6;
import byeWeeks from '../data/byeWeeks.json';

// Star Back is BAL, so this is the one week in 2026 he had no game to miss.
const BAL_BYE = Number(Object.entries(byeWeeks['2026']).find(([, teams]) => teams.includes('BAL'))[0]);

const players = {
    star: { full_name: 'Star Back', position: 'RB', team: 'BAL', gsis_id: '00-0001' },
    sub: { full_name: 'Bench Back', position: 'RB', team: 'NYJ', gsis_id: '00-0002' },
    qb: { full_name: 'Fine Passer', position: 'QB', team: 'BUF', gsis_id: '00-0003' },
    sub2: { full_name: 'Other Back', position: 'RB', team: 'NYJ', gsis_id: '00-0004' },
    newbie: { full_name: 'New Back', position: 'RB', team: 'NYJ', gsis_id: '00-0005' },
    wr: { full_name: 'Flex Catcher', position: 'WR', team: 'NYJ', gsis_id: '00-0006' },
};
const OUT = ['Star Back', 'RB', 'BAL', 'Out', 'Knee', 'Did Not Participate In Practice'];
const OUT_SUB = ['Bench Back', 'RB', 'NYJ', 'Out', 'Knee', 'Did Not Participate In Practice'];
const rosters = [{ roster_id: 1 }, { roster_id: 2 }];

/** `script` maps week -> { starters, points, designated, opp }. */
function world(script, { marketValues, participationByWeek, leftEarlyByWeek, rosterPositions, projectedPpg } = {}) {
    const seasonMatchups = {}, injuriesByWeek = {};
    for (const [week, spec] of Object.entries(script)) {
        seasonMatchups[week] = [
            { roster_id: 1, matchup_id: 1, points: spec.points ?? 100, starters: spec.starters ?? ['star'], players: ['star', 'sub', 'qb', 'sub2', 'newbie', 'wr'], players_points: spec.playerPoints ?? {} },
            { roster_id: 2, matchup_id: 1, points: spec.opp ?? 90, starters: ['qb'], players: ['qb'], players_points: { qb: spec.opp ?? 90 } },
        ];
        if (spec.designated) injuriesByWeek[week] = { '00-0001': OUT, ...(spec.subOut ? { '00-0002': OUT_SUB } : {}) };
    }
    return summarizeInjuryImpact({
        seasonMatchups, injuriesByWeek, rosters, players, season: '2026',
        marketValues, participationByWeek, leftEarlyByWeek, rosterPositions, projectedPpg,
    });
}

/** Weeks a player took the field and left it: [week, pid] pairs. */
const leftEarly = (pairs = []) => pairs.reduce((out, [week, pid]) => {
    out[week] = out[week] || new Set();
    out[week].add(pid);
    return out;
}, {});

/** Everyone played every week except the pairs listed as [week, pid]. */
const participation = (weeks, absences = []) => Object.fromEntries(weeks.map(week => [
    week,
    new Set(Object.keys(players).filter(pid => !absences.some(([w, p]) => w === week && p === pid))),
]));

/** n healthy weeks at a flat score, then the listed out weeks. */
const season = ({ healthy = HEALTHY, healthyScore = 20, outWeeks = [], starters = ['star'], outPoints = {}, opp = 90, points = 100 } = {}) => {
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
        expect(byRoster[2]).toMatchObject({ playersAffected: 0, outWeeks: 0, productionLost: 0, expectedWinsLost: 0, closeLosses: [] });
    });
});

describe('baseline discipline', () => {
    it('averages the healthy games when there is nothing to project from', () => {
        const { byRoster } = world(season({ healthy: HEALTHY, outWeeks: [{}] }));
        expect(byRoster[1].players[0].baselineGames).toBe(HEALTHY);
        expect(byRoster[1].players[0].baseline).toBe(20);
        expect(byRoster[1].players[0].baselineProjected).toBe(false);
    });
    it('excludes the out weeks from the baseline, so zeros cannot drag it down', () => {
        const low = world(season({ healthy: HEALTHY, healthyScore: 20, outWeeks: [{}, {}, {}] }));
        expect(low.byRoster[1].players[0].baseline).toBe(20);
    });
    it('still gives a short sample a baseline, where it once refused', () => {
        // One healthy game used to mean no baseline and no points at all,
        // which said least about the players who missed most.
        const { byRoster } = world(season({ healthy: 1, outWeeks: [{}] }));
        expect(byRoster[1].players[0].baseline).toBe(20);
        expect(byRoster[1].baselinesSkipped).toBe(0);
        expect(byRoster[1].productionLost).toBe(20);
    });
    it('draws nothing when there is neither a healthy game nor a projection', () => {
        const script = { 1: { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 } } };
        const { byRoster } = world(script);
        expect(byRoster[1].players[0].baseline).toBeNull();
        expect(byRoster[1]).toMatchObject({ baselinesSkipped: 1, productionLost: 0, unestimatedOutWeeks: 1 });
    });
});

describe('the preseason projection behind every baseline', () => {
    const projected = ppg => ({ projectedPpg: { star: ppg } });

    it('answers for a player hurt before he ever played a healthy game', () => {
        // The case that used to fall through the floor entirely: a star lost in
        // week 1 had no healthy average, so his absence read as costing nothing.
        const script = {
            1: { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 }, points: 95, opp: 100 },
            2: { designated: true, starters: ['sub'], playerPoints: { star: 0, sub: 3 }, points: 95, opp: 100 },
        };
        const bare = world(script).byRoster[1];
        expect(bare).toMatchObject({ productionLost: 0, expectedWinsLost: 0 });
        const withPrior = world(script, projected(18)).byRoster[1];
        expect(withPrior.players[0].baseline).toBe(18);
        expect(withPrior.productionLost).toBeGreaterThan(14);
        expect(withPrior.expectedWinsLost).toBeGreaterThan(0.5);
    });

    it('lets the projection lead a one-game sample', () => {
        // 1 game at 30 against a projection of 10: (30 + 10*6) / 7.
        const script = season({ healthy: 1, healthyScore: 30, outWeeks: [{}] });
        expect(world(script, projected(10)).byRoster[1].players[0].baseline).toBe(12.9);
    });

    it('splits a sample the same size as the projection is worth', () => {
        const script = season({ healthy: PROJECTION_GAMES, healthyScore: 30, outWeeks: [{}] });
        expect(world(script, projected(10)).byRoster[1].players[0].baseline).toBe(20);
    });

    it('barely moves a long run of games', () => {
        // 11 games at 30 against a projection of 10: (330 + 60) / 17.
        const script = season({ healthy: 11, healthyScore: 30, outWeeks: [{}] });
        expect(world(script, projected(10)).byRoster[1].players[0].baseline).toBe(22.9);
    });

    it('says when a baseline leaned on the projection', () => {
        const script = season({ healthy: 2, outWeeks: [{}] });
        expect(world(script, projected(10)).byRoster[1].players[0].baselineProjected).toBe(true);
        expect(world(script).byRoster[1].players[0].baselineProjected).toBe(false);
    });

    it('ignores a projection of zero rather than averaging it in', () => {
        // Sleeper carries an entry for every player, including those it expects
        // nothing from; treating that as a real forecast would halve a real one.
        const script = season({ healthy: 2, healthyScore: 20, outWeeks: [{}] });
        expect(world(script, projected(0)).byRoster[1].players[0].baseline).toBe(20);
    });

    it('is less sure from one game plus a projection than from a full season', () => {
        const narrow = extra => world(season({
            healthy: extra.healthy, healthyScore: 20, outWeeks: [{ points: 95, opp: 100 }], starters: ['star'],
        }), projected(20)).byRoster[1].expectedWinsLost;
        expect(narrow({ healthy: 1 })).toBeLessThan(narrow({ healthy: 11 }));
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

describe('which starter the absent player displaces', () => {
    /** Six healthy weeks with two other backs starting all along, then one out
     * week. `sub` is the weaker back all season; `sub2` is the better one. */
    const twoBacks = ({ outWeekPoints, starters = ['sub', 'sub2'], subHealthy = 3 }) => {
        const script = {};
        for (let week = 1; week <= HEALTHY; week++) {
            script[week] = { playerPoints: { star: 20, sub: subHealthy, sub2: 15 }, starters: ['star', 'sub', 'sub2'] };
        }
        script[HEALTHY + 1] = { designated: true, starters, playerPoints: { star: 0, ...outWeekPoints } };
        return script;
    };

    it('displaces the starter with the lowest season average, not the week\u2019s lowest score', () => {
        // Hindsight would bench sub2 for busting at 2 and charge 20 - 2 = 18.
        // Nobody could have known that: sub is the weaker back on the season.
        const { byRoster } = world(twoBacks({ outWeekPoints: { sub: 18, sub2: 2 } }));
        expect(byRoster[1].productionLost).toBe(2); // 20 baseline - sub's 18
    });

    it('still charges the full gap when the weaker starter is also the one who busted', () => {
        const { byRoster } = world(twoBacks({ outWeekPoints: { sub: 2, sub2: 18 } }));
        expect(byRoster[1].productionLost).toBe(18);
    });

    it('ranks a starter with no history on this roster by his own score', () => {
        // The reliable back posted a zero; the unproven newcomer is the one a
        // manager would have sat, so the slot is credited with his 2, not the 0.
        const { byRoster } = world(twoBacks({
            subHealthy: 15, outWeekPoints: { sub: 0, newbie: 2 }, starters: ['sub', 'newbie'],
        }));
        expect(byRoster[1].productionLost).toBe(18); // 20 baseline - the newcomer's 2
    });

    it('uses the out player\u2019s own score, not another starter\u2019s, when he was started anyway', () => {
        // Ruled Out, activated late, scored 5. Nobody was displaced, so the
        // gap is against his own 5 rather than the weakest other starter's 3.
        const { byRoster } = world(twoBacks({
            outWeekPoints: { star: 5, sub: 3, sub2: 25 }, starters: ['star', 'sub', 'sub2'],
        }));
        expect(byRoster[1]).toMatchObject({ starterWeeksLost: 1, productionLost: 15 });
    });
});

describe('expected wins lost', () => {
    const narrow = (extra = {}) => world(season({ outWeeks: [{ points: 95, opp: 100 }], starters: ['star'], ...extra }));

    it('turns a narrow loss with a big absence into most of a win, never a whole one', () => {
        const { byRoster } = narrow();
        expect(byRoster[1].losses).toBe(1);
        expect(byRoster[1].expectedWinsLost).toBeGreaterThan(0.8);
        expect(byRoster[1].expectedWinsLost).toBeLessThan(1);
    });

    it('never credits a win, however much was lost', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 120, opp: 100 }], starters: ['star'] }));
        expect(byRoster[1]).toMatchObject({ losses: 0, expectedWinsLost: 0, closeLosses: [] });
    });

    it('gives a blowout next to nothing and keeps it off the list', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 40, opp: 100 }], starters: ['star'] }));
        expect(byRoster[1].losses).toBe(1);
        expect(byRoster[1].expectedWinsLost).toBeLessThan(0.05);
        expect(byRoster[1].closeLosses).toEqual([]);
    });

    it('adds the defeats up instead of counting the ones over a line', () => {
        const one = narrow().byRoster[1].expectedWinsLost;
        const { byRoster } = world(season({
            outWeeks: [{ points: 95, opp: 100 }, { points: 95, opp: 100 }], starters: ['star'],
        }));
        expect(byRoster[1].losses).toBe(2);
        expect(byRoster[1].expectedWinsLost).toBeCloseTo(one * 2, 1);
    });

    it('counts every defeat, so the expected wins have a denominator', () => {
        const { byRoster } = world(season({ outWeeks: [{ points: 95, opp: 100 }], points: 100, opp: 90 }));
        expect(byRoster[1].losses).toBe(1);
    });

    /** Same average, same margin: only the length of the healthy sample moves. */
    const sampleOf = (healthy) => world(season({ healthy, outWeeks: [{ points: 95, opp: 100 }], starters: ['star'] }));

    it('is less sure from a two-game sample than from a ten-game one', () => {
        expect(sampleOf(2).byRoster[1].expectedWinsLost)
            .toBeLessThan(sampleOf(10).byRoster[1].expectedWinsLost);
    });

    it('is less sure about an erratic scorer than a steady one at the same average', () => {
        const build = (scores) => {
            const script = {};
            scores.forEach((points, i) => { script[i + 1] = { playerPoints: { star: points, sub: 3 }, starters: ['star'] }; });
            script[scores.length + 1] = { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 }, points: 95, opp: 100 };
            return world(script).byRoster[1].expectedWinsLost;
        };
        const steady = build([20, 20, 20, 20, 20, 20]);
        const erratic = build([5, 35, 5, 35, 5, 35]);
        expect(erratic).toBeLessThan(steady);
    });

    it('counts out weeks with no healthy game at all as unestimatable', () => {
        const script = { 1: { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 }, points: 95, opp: 100 } };
        const { byRoster } = world(script);
        expect(byRoster[1]).toMatchObject({ unestimatedOutWeeks: 1, expectedWinsLost: 0, closeLosses: [] });
    });

    it('spends a lineup slot once when two players at a position are out together', () => {
        const script = {};
        for (let week = 1; week <= HEALTHY; week++) {
            script[week] = {
                playerPoints: { star: 20, sub: 10, sub2: 15, newbie: 4 },
                starters: ['star', 'sub', 'sub2', 'newbie'],
            };
        }
        script[HEALTHY + 1] = {
            designated: true, subOut: true, starters: ['sub2', 'newbie'],
            playerPoints: { star: 0, sub: 0, sub2: 15, newbie: 4 },
        };
        // Star takes the weaker back's slot (4), the other out back takes the
        // stronger one's (15) and gains nothing. Charging both against the 4
        // would spend that slot twice and report 22.
        expect(world(script).byRoster[1].productionLost).toBe(16);
    });
});

describe('weeks the player never took the field', () => {
    /** Six healthy weeks at 20, one week ruled Out and started, then three
     * weeks the report said nothing about and he scored nothing — the shape a
     * stay on injured reserve leaves behind, since a player there stops being
     * filed on the injury report at all. */
    const onIr = () => {
        const script = {};
        for (let week = 1; week <= 6; week++) script[week] = { playerPoints: { star: 20, sub: 3 }, starters: ['star'] };
        script[7] = { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 }, points: 95, opp: 100 };
        for (let week = 8; week <= 10; week++) script[week] = { playerPoints: { star: 0, sub: 3 }, starters: ['sub'] };
        return script;
    };
    const weeks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const sidelined = [[8, 'star'], [9, 'star'], [10, 'star']];

    it('counts those zeros against the baseline when nothing says he was absent', () => {
        // The old behaviour, still the fallback: three non-games averaged in
        // pull a 20-point back down to 13.3 and understate what he was worth.
        const { byRoster } = world(onIr());
        expect(byRoster[1].players[0].baseline).toBe(13.3);
        expect(byRoster[1].players[0].baselineGames).toBe(9);
    });

    it('leaves them out once participation says he played no game', () => {
        const { byRoster } = world(onIr(), { participationByWeek: participation(weeks, sidelined) });
        expect(byRoster[1].players[0].baseline).toBe(20);
        expect(byRoster[1].players[0].baselineGames).toBe(6);
    });

    it('charges the undeflated baseline for every week he was unavailable', () => {
        // Week 7 ruled Out at the full 20, plus the three weeks on injured
        // reserve at 20 less the fill-in's 3. Deflated to 13.3 and with the
        // reserve weeks unseen, the same season came to 13.3.
        expect(world(onIr(), { participationByWeek: participation(weeks, sidelined) })
            .byRoster[1].productionLost).toBe(71);
        expect(world(onIr()).byRoster[1].productionLost).toBe(13.3);
    });

    it('takes points as proof he played, whatever the participation list says', () => {
        // A scoring week can never be a week he sat out, so a gap in Sleeper's
        // stats must not strike it.
        const { byRoster } = world(onIr(), {
            participationByWeek: participation(weeks, [...sidelined, [3, 'star']]),
        });
        expect(byRoster[1].players[0].baselineGames).toBe(6);
    });

    it('charges for a sidelined week, not just one the report ruled out', () => {
        // The gap this left was bigger than what it caught: across this league
        // 294 sidelined weeks against 196 ruled Out. Week 9 carries no
        // designation at all, because a player on injured reserve stops being
        // filed on the report.
        const script = {};
        for (let week = 1; week <= 6; week++) script[week] = { playerPoints: { star: 20, sub: 3 }, starters: ['star'] };
        script[7] = { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 } };
        script[8] = { playerPoints: { star: 0, sub: 3 }, starters: ['sub'] };
        const weeks = [1, 2, 3, 4, 5, 6, 7, 8];
        const blind = world(script).byRoster[1];
        // Blind to it, week 8 is a healthy zero: it is not charged, and it
        // drags the baseline from 20 to 17.1 so week 7 undercharges too.
        expect(blind).toMatchObject({ outWeeks: 1, sidelinedWeeks: 0, productionLost: 17.1 });
        const seeing = world(script, { participationByWeek: participation(weeks, [[8, 'star']]) }).byRoster[1];
        expect(seeing).toMatchObject({ outWeeks: 1, sidelinedWeeks: 1 });
        expect(seeing.productionLost).toBe(37); // week 7's 20, plus week 8's 20 less the fill-in's 3
    });

    it('keeps a sidelined week out of the count of weeks the report ruled out', () => {
        // "Weeks out" is an exact count of what the official report said, and
        // the report said nothing in these weeks.
        const script = {};
        for (let week = 1; week <= 6; week++) script[week] = { playerPoints: { star: 20, sub: 3 }, starters: ['star'] };
        script[7] = { designated: true, starters: ['star'], playerPoints: { star: 0, sub: 3 } };
        script[8] = { playerPoints: { star: 0, sub: 3 }, starters: ['sub'] };
        const { byRoster } = world(script, { participationByWeek: participation([1, 2, 3, 4, 5, 6, 7, 8], [[8, 'star']]) });
        expect(byRoster[1].outWeeks).toBe(1);
        expect(byRoster[1].sidelinedWeeks).toBe(1);
    });

    it('still charges nothing for a sidelined man who would not have started', () => {
        // A backup quarterback on injured reserve behind a healthy starter
        // costs the lineup nothing, and that is displace()'s call, not a
        // reason to leave his absence unexamined.
        const script = {};
        for (let week = 1; week <= 6; week++) {
            script[week] = { playerPoints: { star: 20, qb: 30, sub: 3 }, starters: ['qb', 'star'] };
        }
        script[7] = { designated: true, starters: ['qb', 'star'], playerPoints: { star: 20, qb: 30, sub: 3 } };
        script[8] = { playerPoints: { star: 20, qb: 30, sub: 3 }, starters: ['qb', 'star'] };
        const { byRoster } = world(script, {
            participationByWeek: participation([1, 2, 3, 4, 5, 6, 7, 8], [[8, 'sub']]),
            rosterPositions: ['QB', 'RB', 'BN'],
        });
        expect(byRoster[1].productionLost).toBe(0);
    });

    it('treats a week with no participation data as unknown, not as absent', () => {
        // Weeks still to come are omitted from the endpoint's payload. Reading
        // that as "nobody played" would wipe out every baseline in the league.
        const { byRoster } = world(onIr(), { participationByWeek: participation([1, 2, 3]) });
        expect(byRoster[1].players[0].baselineGames).toBe(9);
    });
});

describe('which lineup slot the absent player could have taken', () => {
    /** Six healthy weeks, then one week with the star back out. The lineup is
     * a QB, an RB and a FLEX, and the receiver in the flex is the weakest
     * starter of the three. */
    const flexWeek = (outWeekPoints) => {
        const script = {};
        for (let week = 1; week <= HEALTHY; week++) {
            script[week] = {
                playerPoints: { star: 20, qb: 18, sub: 12, wr: 4 },
                starters: ['qb', 'star', 'wr'],
            };
        }
        script[HEALTHY + 1] = {
            designated: true, starters: ['qb', 'sub', 'wr'],
            playerPoints: { star: 0, qb: 18, sub: 12, wr: 4, ...outWeekPoints },
        };
        return script;
    };

    it('takes the flex off a receiver, which position matching could never see', () => {
        const { byRoster } = world(flexWeek(), { rosterPositions: ['QB', 'RB', 'FLEX', 'BN'] });
        expect(byRoster[1].productionLost).toBe(16); // 20 baseline - the receiver's 4
    });

    it('falls back to the man\u2019s own position when the slots are unknown', () => {
        // No roster_positions, so the receiver is invisible and the back can
        // only displace the other back.
        const { byRoster } = world(flexWeek());
        expect(byRoster[1].productionLost).toBe(8); // 20 baseline - the other back's 12
    });

    it('cannot take a slot he is not eligible for', () => {
        // The passer is the weakest starter here, but a running back cannot
        // stand in a QB slot.
        const { byRoster } = world(flexWeek({ qb: 1, wr: 14 }), { rosterPositions: ['QB', 'RB', 'FLEX', 'BN'] });
        expect(byRoster[1].productionLost).toBe(6); // 20 baseline - the receiver's 14
    });

    it('can take a superflex off a quarterback', () => {
        // A back is eligible for a superflex, so a struggling second passer
        // sitting in one is a slot he could have had.
        const script = {};
        for (let week = 1; week <= HEALTHY; week++) {
            script[week] = { playerPoints: { star: 20, sub: 12, qb: 2 }, starters: ['star', 'qb'] };
        }
        script[HEALTHY + 1] = {
            designated: true, starters: ['sub', 'qb'], playerPoints: { star: 0, sub: 12, qb: 2 },
        };
        expect(world(script, { rosterPositions: ['RB', 'SUPER_FLEX', 'BN'] }).byRoster[1].productionLost).toBe(18);
        // The same lineup with a plain QB slot leaves him only the other back.
        expect(world(script, { rosterPositions: ['RB', 'QB', 'BN'] }).byRoster[1].productionLost).toBe(8);
    });

    it('does not count the bench as a slot anyone can be displaced from', () => {
        // scoringSlots drops BN, so the slot list still lines up with starters.
        const { byRoster } = world(flexWeek(), { rosterPositions: ['BN', 'QB', 'RB', 'FLEX'] });
        expect(byRoster[1].productionLost).toBe(16);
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
        const { ranked, byRoster, medianWeeksMissed } = summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: '2026' });
        expect(ranked[0].rosterId).toBe(1);
        expect(byRoster[1].rank).toBe(1);
        expect(byRoster[2].rank).toBe(2);
        expect(medianWeeksMissed).toBe(1);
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

describe('bye weeks', () => {
    /** Six healthy weeks at 20, then the player's own bye, then an Out week. */
    const withBye = ({ byeDesignated = false, season = '2026' } = {}) => {
        const script = {};
        for (let week = 1; week <= HEALTHY; week++) {
            script[week] = { playerPoints: { star: 20, sub: 3 }, starters: ['star'] };
        }
        script[BAL_BYE] = { playerPoints: { star: 0, sub: 3 }, starters: ['star'], designated: byeDesignated };
        script[BAL_BYE + 1] = { designated: true, playerPoints: { star: 0, sub: 3 }, starters: ['star'] };

        const seasonMatchups = {}, injuriesByWeek = {};
        for (const [week, spec] of Object.entries(script)) {
            seasonMatchups[week] = [
                { roster_id: 1, matchup_id: 1, points: 100, starters: spec.starters, players: ['star', 'sub', 'qb'], players_points: spec.playerPoints },
                { roster_id: 2, matchup_id: 1, points: 90, starters: ['qb'], players: ['qb'], players_points: { qb: 90 } },
            ];
            if (spec.designated) injuriesByWeek[week] = { '00-0001': OUT, ...(spec.subOut ? { '00-0002': OUT_SUB } : {}) };
        }
        return summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season });
    };

    it('keeps a bye out of the healthy baseline instead of averaging the zero in', () => {
        const row = withBye().byRoster[1].players[0];
        // Averaging the bye in would give 20 * 6 / 7 = 17.1 and understate every loss.
        expect(row.baseline).toBe(20);
        expect(row.baselineGames).toBe(HEALTHY);
    });

    it('never counts a bye as a week lost, even if the report listed the player', () => {
        const onBye = withBye({ byeDesignated: true }).byRoster[1];
        const normal = withBye().byRoster[1];
        expect(onBye.outWeeks).toBe(normal.outWeeks);
        expect(onBye.productionLost).toBe(normal.productionLost);
    });

    it('draws no baseline at all for a season whose byes are unknown', () => {
        const summary = withBye({ season: '2099' }).byRoster[1];
        expect(summary.byesKnown).toBe(false);
        expect(summary.productionLost).toBe(0);
        expect(summary.players[0].baseline).toBe(null);
        // The exact counts do not depend on byes, so they still stand.
        expect(summary.outWeeks).toBeGreaterThan(0);
    });
});

describe('ranking weights who was lost, not how many weeks', () => {
    const QB_OUT = ['Fine Passer', 'QB', 'BUF', 'Out', 'Shoulder', 'Did Not Participate In Practice'];

    /** Roster 1 loses a cheap player for 3 weeks; roster 2 loses a star for 1. */
    const twoRosters = marketValues => {
        const seasonMatchups = {}, injuriesByWeek = {};
        for (let week = 1; week <= 3; week++) {
            seasonMatchups[week] = [
                { roster_id: 1, matchup_id: 1, points: 100, starters: ['star'], players: ['star'], players_points: { star: 10 } },
                { roster_id: 2, matchup_id: 1, points: 90, starters: ['qb'], players: ['qb'], players_points: { qb: 9 } },
            ];
            injuriesByWeek[week] = week === 1 ? { '00-0001': OUT, '00-0003': QB_OUT } : { '00-0001': OUT };
        }
        return summarizeInjuryImpact({ seasonMatchups, injuriesByWeek, rosters, players, season: '2026', marketValues });
    };

    it('puts one week without a star above three weeks without a bench player', () => {
        const { byRoster, ranked } = twoRosters({ star: 100, qb: 9000 });
        expect(byRoster[1].outWeeks).toBe(3);
        expect(byRoster[2].outWeeks).toBe(1);
        // 1 x 9000 beats 3 x 100, which raw week counting would have reversed.
        expect(ranked[0].rosterId).toBe(2);
        expect(byRoster[2].rank).toBe(1);
        expect(byRoster[1].rank).toBe(2);
    });

    it('still ranks by weeks out when the loss is also the bigger one', () => {
        const { byRoster } = twoRosters({ star: 9000, qb: 100 });
        expect(byRoster[1].rank).toBe(1);
    });

    it('falls back to weeks out when no market value is known', () => {
        const { byRoster, valuesKnown } = twoRosters(undefined);
        expect(valuesKnown).toBe(false);
        expect(byRoster[1].rank).toBe(1);
        expect(byRoster[2].rank).toBe(2);
    });

    it('reports the median burden so a team can be read against the league', () => {
        const { medianValueWeighted } = twoRosters({ star: 100, qb: 9000 });
        // Two rosters: 300 and 9000.
        expect(medianValueWeighted).toBe((300 + 9000) / 2);
    });
});

// A man who starts, is hurt on the opening drive and is helped off has a full
// stat line, a gp of 1 and nothing on the report, because he was fit at
// kickoff. Before this his near-empty score was banked as a healthy game, which
// deflated the baseline of exactly the player whose later absence cost most.
describe('a game left early', () => {
    const ALL = Array.from({ length: HEALTHY + 2 }, (_, i) => i + 1);

    it('keeps the short outing out of the baseline instead of averaging its zero in', () => {
        const script = season({ healthy: HEALTHY, healthyScore: 20, outWeeks: [{}] });
        const short = HEALTHY + 2;
        script[short] = { playerPoints: { star: 0, sub: 3 }, starters: ['star'] };
        const banked = world(script, { participationByWeek: participation(ALL) });
        const kept = world(script, {
            participationByWeek: participation(ALL),
            leftEarlyByWeek: leftEarly([[short, 'star']]),
        });
        expect(banked.byRoster[1].players[0].baseline).toBeLessThan(20);
        expect(kept.byRoster[1].players[0].baseline).toBe(20);
        expect(kept.byRoster[1].players[0].baselineGames).toBe(HEALTHY);
    });

    it('charges the shortfall against his own average, with no starter displaced', () => {
        const short = HEALTHY + 1;
        const script = season({ healthy: HEALTHY, healthyScore: 20 });
        script[short] = { playerPoints: { star: 4, sub: 3 }, starters: ['star'], points: 100, opp: 90 };
        const { byRoster } = world(script, {
            participationByWeek: participation(Array.from({ length: short }, (_, i) => i + 1)),
            leftEarlyByWeek: leftEarly([[short, 'star']]),
        });
        // 20 of his own, less the 4 he managed. Nobody came in for him, so the
        // bench back's score never enters it.
        expect(byRoster[1].players[0].productionLost).toBe(16);
        expect(byRoster[1].leftEarlyWeeks).toBe(1);
        expect(byRoster[1].leftEarlyStarts).toBe(1);
    });

    it('costs nothing when the short outing still beat his average', () => {
        const short = HEALTHY + 1;
        const script = season({ healthy: HEALTHY, healthyScore: 20 });
        script[short] = { playerPoints: { star: 31, sub: 3 }, starters: ['star'] };
        const { byRoster } = world(script, {
            participationByWeek: participation(Array.from({ length: short }, (_, i) => i + 1)),
            leftEarlyByWeek: leftEarly([[short, 'star']]),
        });
        // Paying out here would reward the roster for an efficient few snaps,
        // which is what a benching looks like from the outside.
        expect(byRoster[1].players[0].productionLost).toBe(0);
    });

    it('costs nothing when he was on the bench that week', () => {
        const short = HEALTHY + 1;
        const script = season({ healthy: HEALTHY, healthyScore: 20 });
        script[short] = { playerPoints: { star: 0, sub: 3 }, starters: ['sub'] };
        const { byRoster } = world(script, {
            participationByWeek: participation(Array.from({ length: short }, (_, i) => i + 1)),
            leftEarlyByWeek: leftEarly([[short, 'star']]),
        });
        expect(byRoster[1].players[0].productionLost).toBe(0);
        expect(byRoster[1].leftEarlyWeeks).toBe(1);
        expect(byRoster[1].leftEarlyStarts).toBe(0);
    });

    it('is not counted as a week missed: he was there', () => {
        const short = HEALTHY + 1;
        const script = season({ healthy: HEALTHY, healthyScore: 20 });
        script[short] = { playerPoints: { star: 1, sub: 3 }, starters: ['star'] };
        const { byRoster } = world(script, {
            participationByWeek: participation(Array.from({ length: short }, (_, i) => i + 1)),
            leftEarlyByWeek: leftEarly([[short, 'star']]),
        });
        expect(byRoster[1]).toMatchObject({ outWeeks: 0, sidelinedWeeks: 0, leftEarlyWeeks: 1 });
    });
});

describe('players hit', () => {
    const WEEKS = Array.from({ length: HEALTHY + 1 }, (_, i) => i + 1);

    it('counts a player who missed a week he would have been in the lineup for', () => {
        const { byRoster } = world(season({ healthy: HEALTHY, outWeeks: [{}], starters: ['star'] }),
            { participationByWeek: participation(WEEKS) });
        expect(byRoster[1].playersAffected).toBe(1);
    });

    it('leaves out a man who was never in the lineup all season', () => {
        // Rows open on any evidence of unavailability, so a deep bench player
        // who sat out one week reaches the log. He was not a loss the manager
        // felt, and counting him made this read 32 of a 33-man roster.
        const script = season({ healthy: HEALTHY, outWeeks: [{}], starters: ['star'] });
        const { byRoster } = world(script, {
            // 'sub2' never starts anywhere in `season`, and misses the last week.
            participationByWeek: participation(WEEKS, [[HEALTHY + 1, 'sub2']]),
        });
        expect(byRoster[1].players.map(p => p.pid)).toContain('sub2');
        expect(byRoster[1].playersAffected).toBe(1);
    });
});
