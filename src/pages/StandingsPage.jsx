import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import StandingsPower from '../features/analytics/components/StandingsPower';
import { useSeasonMatchups } from '../features/analytics/hooks/useSeasonMatchups';

const StandingsPage = () => {
    const ctx = useOutletContext();
    const { league, rosters, users, state, user, completedWeek } = ctx || {};
    // Standings stop at the regular season, and only finished weeks count.
    const lastWeek = Math.max(1, Math.min(completedWeek || 1, (league?.settings?.playoff_week_start || 19) - 1));
    const [chosenWeek, setChosenWeek] = useState(null);
    const selectedWeek = Math.min(chosenWeek || lastWeek, lastWeek);
    const queryClient = useQueryClient();

    const isHistoricalSeason = league?.season && state?.season &&
        Number(league.season) < Number(state.season);
    const anchorLabel = isHistoricalSeason ? '(Final)' : '(Latest)';

    const { seasonMatchups, loading, error } = useSeasonMatchups(league?.league_id, selectedWeek);
    const weekOptions = Array.from({ length: lastWeek }, (_, i) => i + 1);

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-3 items-center justify-between"><h1 className="sr-only md:not-sr-only md:text-2xl md:font-bold">Standings</h1>
                <label className="inline-flex items-center gap-2 bg-bg-2 px-2.5 py-1 rounded-md border border-line focus-within:ring-1 focus-within:ring-signal focus-within:border-signal">
                    <span className="font-mono text-2xs uppercase tracking-wider text-text-mute">Through Week</span>
                    <select
                        className="bg-transparent text-sm font-semibold text-text border-none focus:ring-0 focus:outline-none cursor-pointer py-1 pr-6 tnum"
                        aria-label="Through week"
                        value={selectedWeek}
                        onChange={(e) => setChosenWeek(Number(e.target.value))}
                    >
                        {weekOptions.map((w) => (
                            <option key={w} value={w}>
                                {w}{w === lastWeek ? ` ${anchorLabel}` : ''}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            <StandingsPower
                league={league}
                rosters={rosters}
                users={users}
                seasonMatchups={seasonMatchups}
                currentUserId={user?.user_id}
                week={selectedWeek}
                loading={loading}
                error={error}
                onRetry={() => queryClient.refetchQueries({ queryKey: ['leagueMatchups', league?.league_id] })}
            />
        </div>
    );
};

export default StandingsPage;
