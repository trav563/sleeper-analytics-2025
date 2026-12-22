import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, afterEach, it, expect } from 'vitest';
import StandingsPower from './StandingsPower';

const users = ['Ann', 'Bo', 'Cy', 'Di'].map((display_name, i) => ({ user_id: `u${i + 1}`, display_name }));
const rosters = users.map((u, i) => ({ roster_id: i + 1, owner_id: u.user_id }));
const game = (id, a, pa, b, pb) => [{ roster_id: a, matchup_id: id, points: pa }, { roster_id: b, matchup_id: id, points: pb }];
// Ann outscores two teams but meets Bo every week, so Ann is unlucky and Cy (3rd in points) is lucky.
const seasonMatchups = { 1: [...game(1, 1, 110, 2, 120), ...game(2, 3, 90, 4, 80)], 2: [...game(1, 1, 111, 2, 121), ...game(2, 3, 91, 4, 81)] };
const props = { league: { league_id: 'l', settings: { playoff_teams: 2, playoff_week_start: 15 } }, users, rosters, seasonMatchups, week: 2 };

let host, root;
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const render = extra => act(async () => root.render(<MemoryRouter><StandingsPower {...props} {...extra} /></MemoryRouter>));
const rowNames = () => [...host.querySelectorAll('button[aria-label^="View"]')].map(b => b.getAttribute('aria-label').match(/View (\w+)/)[1]);

it('orders the Luck tab by luck and shows the number', async () => {
    await render();
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Luck').click());
    expect(rowNames()).toEqual(['Cy', 'Bo', 'Di', 'Ann']);
    expect(host.textContent).not.toContain('Playoff Cut');
    expect(host.querySelector('button[aria-label^="View Cy"]').textContent).toContain('+1.3');
});
it('says it is loading, or failed, instead of calling standings unavailable', async () => {
    await render({ seasonMatchups: {}, loading: true });
    expect(host.textContent).toContain('Loading standings');
    await render({ seasonMatchups: {}, error: 'failed' });
    expect(host.textContent).toContain('Could not load');
    await render({ seasonMatchups: {} });
    expect(host.textContent).toContain('Standings unavailable');
});
