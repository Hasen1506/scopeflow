/** Leaves with a full page load: for API routes that redirect, and when nothing of the current page may stay in memory. */
export const leaveTo = (path: string) => { location.assign(path); };
