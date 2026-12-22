import { Link } from 'react-router-dom';
import { ArrowLeftRight, Check, LogOut, Moon, Sun, Users, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '../ui/Dialog';

const row = 'flex w-full items-center gap-3 min-h-12 px-3 rounded-md text-left text-sm font-semibold';

/** Phone sheet: which league and season you are looking at, plus account settings. */
export default function LeagueSheet({ open, onClose, user, leagues, leagueId, leagueHistory, onLeague, onSeason, theme, onToggleTheme, onSignOut }) {
    const seasonIds = new Set((leagueHistory || []).map(l => l.league_id));
    return (
        <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }} side="bottom">
            <DialogContent side="bottom" className="bg-bg-1 border-t border-line px-4 pt-3">
                <div className="flex items-center justify-between mb-2">
                    <DialogTitle className="text-lg">{leagueId ? 'League' : 'Account'}</DialogTitle>
                    <button type="button" onClick={onClose} aria-label="Close" className="grid place-items-center w-11 h-11 -mr-2 text-text-dim"><X className="w-5 h-5" /></button>
                </div>

                {leagues.length > 0 && (
                    <ul className="mb-3 rounded-lg border border-line divide-y divide-line overflow-hidden">
                        {leagues.map(l => {
                            // An older season of a league is still that league.
                            const active = l.league_id === leagueId || (seasonIds.has(l.league_id) && seasonIds.has(leagueId));
                            return (
                                <li key={l.league_id}>
                                    <button type="button" onClick={() => onLeague(l.league_id)} aria-current={active ? 'true' : undefined} className={`${row} rounded-none ${active ? 'bg-bg-3 text-signal' : ''}`}>
                                        <span className="min-w-0 flex-1 truncate">{l.name}</span>
                                        {active && <Check className="w-4 h-4" aria-hidden="true" />}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}

                {leagueId && leagueHistory?.length > 1 && (
                    <div className="mb-3">
                        <p id="sheet-season" className="text-xs text-text-dim mb-1.5">Season</p>
                        <div role="group" aria-labelledby="sheet-season" className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
                            {leagueHistory.map(l => (
                                <button key={l.league_id} type="button" onClick={() => onSeason(l.league_id)} aria-pressed={l.league_id === leagueId} className={`shrink-0 min-h-11 px-4 rounded-md border text-sm font-semibold tnum ${l.league_id === leagueId ? 'border-signal text-signal bg-bg-3' : 'border-line text-text-dim'}`}>
                                    {l.season}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="border-t border-line pt-2">
                    {leagueId && (
                        <Link to={`/league/${leagueId}/my-team?choose-team=1`} onClick={onClose} className={row}>
                            <Users className="w-5 h-5 text-text-dim" aria-hidden="true" />Choose a team
                        </Link>
                    )}
                    <button type="button" onClick={onToggleTheme} className={row}>
                        {theme === 'dark' ? <Sun className="w-5 h-5 text-text-dim" aria-hidden="true" /> : <Moon className="w-5 h-5 text-text-dim" aria-hidden="true" />}
                        {theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                    </button>
                    {user ? (
                        <button type="button" onClick={onSignOut} className={row}>
                            <LogOut className="w-5 h-5 text-text-dim" aria-hidden="true" />
                            <span>Sign out <span className="font-normal text-text-dim">@{user.username}</span></span>
                        </button>
                    ) : (
                        <Link to="/" onClick={onClose} className={row}><ArrowLeftRight className="w-5 h-5 text-text-dim" aria-hidden="true" />Switch league or username</Link>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
