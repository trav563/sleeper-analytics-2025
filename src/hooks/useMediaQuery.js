import { useSyncExternalStore } from 'react';

/** Live result of a CSS media query; for when hiding with CSS would still do the work. */
export function useMediaQuery(query) {
    return useSyncExternalStore(
        notify => {
            const list = window.matchMedia?.(query);
            list?.addEventListener('change', notify);
            return () => list?.removeEventListener('change', notify);
        },
        () => !!window.matchMedia?.(query).matches
    );
}
