import { lazy, Suspense } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import HistoricalBanner from '../components/layout/HistoricalBanner';

const TOOLS = [
    { id: 'trade-finder', label: 'Trade Finder', hint: 'Fair offers that help both teams', group: 'Trades', currentOnly: true, Component: lazy(() => import('../features/tools/components/TradeFinder')) },
    { id: 'trade-simulator', label: 'Trade Simulator', hint: 'Compare any two sides of a deal', group: 'Trades', currentOnly: true, Component: lazy(() => import('../features/tools/components/TradeSimulator')) },
    { id: 'trade-retro', label: 'Trade Retro', hint: 'How this season’s trades look now', group: 'Trades', Component: lazy(() => import('../features/tools/components/TradeRetro')) },
    { id: 'lineup-checker', label: 'Lineup Check', hint: 'Injured, bye and empty starters, league-wide', group: 'Team', currentOnly: true, Component: lazy(() => import('../features/league/components/LineupChecker')) },
    { id: 'roster-clogger', label: 'Roster Clogger', hint: 'Bench players worth replacing off waivers', group: 'Team', currentOnly: true, Component: lazy(() => import('../features/tools/components/RosterClogger')) },
    { id: 'dynasty-window', label: 'Dynasty Window', hint: 'Who is contending, and who is rebuilding', group: 'Dynasty', Component: lazy(() => import('../features/tools/components/DynastyWindow')) },
    { id: 'dynasty-landscape', label: 'Competitive Window', hint: 'Every team by age and production', group: 'Dynasty', Component: lazy(() => import('../features/tools/components/DynastyLandscape')) },
    { id: 'draft-board', label: 'Draft Board', hint: 'Every rookie and startup pick', group: 'Dynasty', Component: lazy(() => import('../features/tools/components/DraftBoard')) },
    { id: 'tank-tracker', label: 'Tank Tracker', hint: 'Projected rookie draft order', group: 'Dynasty', Component: lazy(() => import('../features/tools/components/TankTracker')) },
    { id: 'schedule-generator', label: 'Schedule Generator', hint: 'Build a balanced league schedule', group: 'League', Component: lazy(() => import('../features/tools/components/ScheduleGenerator')) },
];
const GROUPS = ['Trades', 'Team', 'Dynasty', 'League'];

export default function ToolsPage() {
    const { leagueId } = useParams();
    const context = useOutletContext();
    const [params, setParams] = useSearchParams();
    // Phones and tablets start on the list; wide screens keep it beside the tool.
    const wide = useMediaQuery('(min-width: 1024px)');
    const chosen = TOOLS.find(t => t.id === params.get('tool'));
    const active = chosen || TOOLS[0];
    const choose = id => { const next = new URLSearchParams(params); if (id) next.set('tool', id); else next.delete('tool'); setParams(next); window.scrollTo(0, 0); };
    const historical = Number(context.league?.season) < Number(context.state?.season);
    const Component = active.Component;
    if (!wide && !chosen) return <div className="space-y-4">
        <h1 className="text-2xl font-bold">Tools</h1>
        {GROUPS.map(group => <section key={group}>
            <h2 className="text-sm font-semibold text-text-dim mb-2">{group}</h2>
            <div className="grid sm:grid-cols-2 rounded-xl border border-line bg-bg-1 divide-y divide-line sm:divide-y-0 overflow-hidden">
                {TOOLS.filter(t => t.group === group).map(t => {
                    const closed = historical && t.currentOnly;
                    return <button key={t.id} type="button" onClick={() => choose(t.id)} className="flex items-center gap-3 min-h-16 px-4 py-3 text-left">
                        <span className="min-w-0 flex-1"><span className={`block text-base font-semibold ${closed ? 'text-text-dim' : ''}`}>{t.label}</span><span className="block text-sm text-text-dim">{closed ? 'Current season only' : t.hint}</span></span>
                        <ChevronRight className="w-5 h-5 shrink-0 text-text-mute" aria-hidden="true" />
                    </button>;
                })}
            </div>
        </section>)}
    </div>;
    return <div className="space-y-4 lg:space-y-5">
        <button type="button" onClick={() => choose(null)} className="lg:hidden inline-flex items-center gap-1.5 min-h-11 text-sm font-semibold text-signal"><ArrowLeft className="w-4 h-4" aria-hidden="true" />All tools</button>
        <header className="hidden lg:block"><h1 className="text-2xl font-bold">League Tools</h1><p className="text-sm text-text-dim mt-1">Choose a tool. Your inputs stay here while you explore.</p></header>
        <HistoricalBanner message="Historical season: current trade and lineup recommendations are unavailable." />
        <div className="grid lg:grid-cols-[200px_minmax(0,1fr)] gap-5 items-start">
            <nav aria-label="League tools" className="hidden lg:block sticky top-24 bg-bg-1 rounded-xl border border-line p-3 space-y-4">
                {GROUPS.map(group => <div key={group}><h2 className="text-xs font-semibold text-text-dim px-3 mb-1">{group}</h2>{TOOLS.filter(t => t.group === group).map(t => <button key={t.id} onClick={() => choose(t.id)} aria-current={t.id === active.id ? 'page' : undefined} className={`block text-left w-full min-h-11 px-3 rounded-md text-sm ${t.id === active.id ? 'bg-signal/10 text-signal' : 'text-text-dim hover:bg-bg-2'}`}>{t.label}</button>)}</div>)}
            </nav>
            <div className="min-w-0" id="selected-tool">
                {historical && active.currentOnly ? <p className="p-5 bg-bg-1 border border-line rounded-xl text-sm">{active.label} needs the current season. Choose a historical tool or switch seasons.</p>
                    : <Suspense fallback={<p role="status" className="p-8 text-text-dim">Loading {active.label}…</p>}><Component key={`${leagueId}:${active.id}`} {...context} leagueId={leagueId} /></Suspense>}
            </div>
        </div>
    </div>;
}
