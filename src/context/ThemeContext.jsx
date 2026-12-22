import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext({ theme: 'dark', toggleTheme: () => {} });

/**
 * Dark-first theme. The inline script in index.html resolves the persisted
 * preference onto <html data-theme> before first paint (no flash); this
 * provider initializes from that resolved attribute so context and DOM agree,
 * then keeps localStorage + the attribute in sync on toggle.
 */
export const ThemeProvider = ({ children }) => {
    const [theme, setTheme] = useState(() =>
        document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
    );

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        // Phone browser bars take their colour from here.
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
        try { localStorage.setItem('theme', theme); } catch { /* storage unavailable */ }
    }, [theme]);

    const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

    return (
        <ThemeContext.Provider value={{ theme, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => useContext(ThemeContext);
