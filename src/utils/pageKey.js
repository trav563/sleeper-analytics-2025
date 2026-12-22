/**
 * Which page a path belongs to. Moving between weeks of a matchup stays on the
 * same page, so it must not remount it or jump the reader back to the top.
 */
export const pageKey = pathname => pathname.replace(/\/matchup\/\d+$/, '/matchup');
