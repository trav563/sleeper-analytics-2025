import { useEffect, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { leagueSections } from './leagueSections';

/** Phone-only strip above the pages that live under the League tab. */
export default function LeagueTabs() {
    const { leagueId } = useParams();
    const { pathname, search } = useLocation();
    const sections = leagueSections(leagueId, pathname, search);
    const active = sections?.find(s => s.active)?.label;
    const activeRef = useRef(null);
    useEffect(() => { activeRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [active]);
    if (!sections) return null;
    return (
        <nav aria-label="League pages" className="league-tabs md:hidden sticky z-40 -mx-4 -mt-3 mb-2 border-b border-line bg-bg/95 backdrop-blur overflow-x-auto no-scrollbar">
            <div className="flex w-max min-w-full px-2">
                {sections.map(s => (
                    <Link
                        key={s.label}
                        ref={s.active ? activeRef : undefined}
                        to={s.href}
                        aria-current={s.active ? 'page' : undefined}
                        className={`flex items-center min-h-11 px-3 text-sm font-semibold whitespace-nowrap border-b-2 ${s.active ? 'border-signal text-signal' : 'border-transparent text-text-dim'}`}
                    >
                        {s.label}
                    </Link>
                ))}
            </div>
        </nav>
    );
}
