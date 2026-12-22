/** Parts of the progression that everyone sees. The rest shows only in a page opened with `?dev`, until it has been checked. */
export const LIVE = { scroll: true, foes: true };
export const live = (part: keyof typeof LIVE) => LIVE[part] || (typeof window !== 'undefined' && 'game' in window);
