import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from './Navbar';
import LeagueTabs from './LeagueTabs';
import ScrollManager from './ScrollManager';
import { leagueSections } from './leagueSections';
import { pageKey } from '../../utils/pageKey';

const mock = vi.hoisted(() => ({ sleeper: null }));
vi.mock('../../context/SleeperContext', () => ({ useSleeper: () => mock.sleeper }));

let host, root;
const nav = { go: null };
function Go() { const navigate = useNavigate(); useEffect(() => { nav.go = navigate; }); return null; }
const render = path => act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
        <Go /><ScrollManager /><Navbar />
        <Routes><Route path="/league/:leagueId/*" element={<LeagueTabs />} /><Route path="*" element={null} /></Routes>
    </MemoryRouter>));
const bar = () => [...host.querySelectorAll('nav[aria-label="Primary mobile navigation"] a')];
const lit = () => bar().filter(a => a.getAttribute('aria-current') === 'page').map(a => a.textContent);
const leagueButton = () => host.querySelector('button[aria-haspopup="dialog"]');

beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    window.scrollTo = vi.fn();
    mock.sleeper = {
        user: { user_id: 'u', username: 'sam', display_name: 'Sam' }, season: '2026',
        leagues: [{ league_id: '10', name: 'First', season: '2026' }, { league_id: '20', name: 'Second', season: '2026' }],
        leagueHistory: [{ league_id: '10', name: 'First', season: '2026' }, { league_id: '9', name: 'First', season: '2025' }],
        getLeagues: vi.fn(), signOut: vi.fn(),
    };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('bottom bar', () => {
    it('has the five tabs and no second menu', () => {
        render('/league/10');
        expect(bar().map(a => a.textContent)).toEqual(['Home', 'Matchup', 'Team', 'League', 'Tools']);
        expect(host.querySelector('#mobile-menu-toggle, #mobile-more')).toBeNull();
    });
    it.each([
        ['', 'Home'], ['/matchup/3', 'Matchup'], ['/team/4', 'Team'], ['/standings', 'League'],
        ['/analytics', 'League'], ['/history', 'League'], ['/recap', 'League'], ['/tools', 'Tools'],
    ])('lights one tab for %s', (path, label) => { render(`/league/10${path}`); expect(lit()).toEqual([label]); });
    it('scrolls to the top when the current tab is tapped again', () => {
        render('/league/10/tools');
        act(() => bar()[4].click());
        expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    });
});

describe('league pages strip', () => {
    it('links to existing routes and marks the current page', () => {
        render('/league/10/history');
        const links = [...host.querySelectorAll('nav[aria-label="League pages"] a')];
        expect(links.map(a => a.getAttribute('href'))).toEqual(['/league/10/standings', '/league/10/analytics', '/league/10/analytics?tab=rivalries', '/league/10/history', '/league/10/recap']);
        expect(links.filter(a => a.getAttribute('aria-current')).map(a => a.textContent)).toEqual(['History']);
    });
    it('tells Rivalries apart from Analytics, and stays off other pages', () => {
        const active = search => leagueSections('10', '/league/10/analytics', search).filter(s => s.active).map(s => s.label);
        expect(active('?tab=rivalries')).toEqual(['Rivalries']);
        expect(active('?tab=injuries')).toEqual(['Analytics']);
        expect(leagueSections('10', '/league/10/tools')).toBeNull();
    });
});

describe('league sheet', () => {
    const dialog = () => document.querySelector('[role="dialog"]');
    const press = text => act(() => [...dialog().querySelectorAll('button')].find(b => b.textContent.includes(text)).click());
    it('switches league and closes', () => {
        render('/league/10');
        act(() => leagueButton().click());
        expect(dialog()).not.toBeNull();
        press('Second');
        expect(dialog()).toBeNull();
        expect(bar()[0].getAttribute('href')).toBe('/league/20');
    });
    it('switches season and keeps the page', () => {
        render('/league/10/standings');
        act(() => leagueButton().click());
        press('2025');
        expect(bar()[3].getAttribute('href')).toBe('/league/9/standings');
        expect(lit()).toEqual(['League']);
    });
    it('signs out', () => {
        render('/league/10');
        act(() => leagueButton().click());
        press('Sign out');
        expect(mock.sleeper.signOut).toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });
});

describe('scroll position', () => {
    it('opens new pages at the top, stays put between weeks, and restores on Back', () => {
        window.scrollTo.mockImplementation((x, y) => { window.scrollY = typeof x === 'object' ? x.top : y; });
        render('/league/10/matchup/3');
        window.scrollY = 400; act(() => { window.dispatchEvent(new Event('scroll')); });
        act(() => nav.go('/league/10/matchup/4'));
        expect(window.scrollTo).not.toHaveBeenCalled();
        act(() => { window.dispatchEvent(new Event('scroll')); });
        act(() => nav.go('/league/10/tools'));
        expect(window.scrollY).toBe(0);
        act(() => nav.go(-1));
        expect(window.scrollY).toBe(400);
    });
    it('treats weeks of a matchup as one page', () => {
        expect(pageKey('/league/1/matchup/3')).toBe(pageKey('/league/1/matchup/4'));
        expect(pageKey('/league/1/team/3')).not.toBe(pageKey('/league/1/team/4'));
    });
});
