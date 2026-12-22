/** Pages under the League tab. Each links to a route that already existed. */
const SECTIONS = [
    { path: 'standings', label: 'Standings' },
    { path: 'analytics', label: 'Analytics' },
    { path: 'analytics', tab: 'rivalries', label: 'Rivalries' },
    { path: 'history', label: 'History' },
    { path: 'recap', label: 'The Roast' },
];

/** Sections with links and the active one marked; null outside the League tab. */
export function leagueSections(leagueId, pathname, search = '') {
    const current = pathname.match(/^\/league\/[^/]+\/([^/]+)/)?.[1];
    if (!SECTIONS.some(s => s.path === current)) return null;
    const rivalries = new URLSearchParams(search).get('tab') === 'rivalries';
    return SECTIONS.map(s => ({
        label: s.label,
        href: `/league/${leagueId}/${s.path}${s.tab ? `?tab=${s.tab}` : ''}`,
        active: s.path === current && (current !== 'analytics' || !!s.tab === rivalries),
    }));
}
