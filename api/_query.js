// The edge cache keys on the full URL, so an unknown or absurd parameter is a
// cache miss that runs the function and its upstream fetches on our bill.
export const onlyParams = (query, allowed) => Object.keys(query || {}).every(key => allowed.includes(key));

/** A season someone could be looking at. Next year's leagues open in December. */
export const validSeason = season =>
    /^\d{4}$/.test(String(season)) && season >= 2015 && season <= new Date().getFullYear() + 1;
