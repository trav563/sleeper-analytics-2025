import { describe, it, expect } from 'vitest';
import { buildPickLedger, nextRookieDraftYear } from './pickLedger';

const league = { season: '2027', previous_league_id: '1', settings: { type: 2, draft_rounds: 1 } };
const rosters = [{ roster_id: 1 }, { roster_id: 2 }];
const years = drafts => [...new Set(buildPickLedger(league, rosters, [], {}, true, drafts).allPicks.map(p => p.year))];

describe('pick ledger years', () => {
    it('includes this season while its rookie draft is still to come', () => {
        expect(years([{ season: '2027', status: 'pre_draft' }])).toEqual([2027, 2028, 2029]);
        expect(nextRookieDraftYear(league, [{ season: '2027', status: 'drafting' }])).toBe(2027);
    });
    it('drops this season once the draft is complete or unknown', () => {
        expect(years([{ season: '2027', status: 'complete' }])).toEqual([2028, 2029]);
        expect(years([])).toEqual([2028, 2029]);
    });
    it('does not treat a startup draft as rookie picks', () => {
        expect(nextRookieDraftYear({ ...league, previous_league_id: null }, [{ season: '2027', status: 'pre_draft' }])).toBe(2028);
    });
    it('moves traded picks in the pending draft', () => {
        const { ledgerByRoster } = buildPickLedger(league, rosters, [{ season: '2027', round: 1, roster_id: 1, owner_id: 2 }], {}, true, [{ season: '2027', status: 'pre_draft' }]);
        expect(ledgerByRoster[2].filter(p => p.year === 2027)).toHaveLength(2);
    });
});
