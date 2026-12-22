import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { pageKey } from '../../utils/pageKey';

const positions = new Map();

/** New pages open at the top; Back and Forward return to where you were. */
export default function ScrollManager() {
    const { pathname, key } = useLocation();
    const type = useNavigationType();
    const page = pageKey(pathname);
    const previousPage = useRef(page);

    useLayoutEffect(() => {
        window.history.scrollRestoration = 'manual';
        const save = () => positions.set(key, window.scrollY);
        window.addEventListener('scroll', save, { passive: true });
        return () => window.removeEventListener('scroll', save);
    }, [key]);

    useLayoutEffect(() => {
        const changed = previousPage.current !== page;
        previousPage.current = page;
        if (type !== 'POP') {
            if (changed) window.scrollTo(0, 0);
            return;
        }
        const target = positions.get(key);
        if (target === undefined) {
            if (changed) window.scrollTo(0, 0);
            return;
        }
        // The page may still be loading and too short, so keep trying briefly,
        // and give up the moment the reader scrolls for themself.
        const deadline = performance.now() + 2000;
        let frame;
        const stop = () => cancelAnimationFrame(frame);
        const restore = () => {
            window.scrollTo(0, target);
            if (Math.abs(window.scrollY - target) > 1 && performance.now() < deadline) frame = requestAnimationFrame(restore);
        };
        restore();
        const events = ['wheel', 'touchstart', 'keydown'];
        events.forEach(e => window.addEventListener(e, stop, { passive: true }));
        return () => { stop(); events.forEach(e => window.removeEventListener(e, stop)); };
    }, [key, page, type]);

    return null;
}
