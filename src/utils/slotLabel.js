const SHORT = { SUPER_FLEX: 'SF', FLEX: 'FLX', REC_FLEX: 'W/T', WRRB_FLEX: 'W/R', IDP_FLEX: 'IDP' };

/** Lineup slot names short enough for a phone column ("SUPER_FLEX" → "SF"). */
export const slotLabel = slot => SHORT[slot] || slot;
