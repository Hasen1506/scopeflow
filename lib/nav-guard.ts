/** Counts the owner's own navigations and draft edits, so a slow load can tell whether the owner moved on
 * while it waited (e.g. the first /api/scopes must not bounce a "New scope" click back to the project list). */
export type NavGuard={bump():void;mark():number;unchanged(mark:number):boolean};
export function navGuard():NavGuard{let n=0;return {bump(){n++;},mark(){return n;},unchanged(mark){return mark===n;}};}

/** UX-02: which project the page is showing, for answers that arrive late. A slow "open A" must not replace
 * the project B opened after it, and a re-read of A must not land once B (or a new draft) is on screen. */
export function projectLoads(){let moves=0,opens=0,reads=0;return {
 /** Another project, or a new draft, went on screen. */
 moved(){moves++;},
 /** Starts opening a project: `current` while nothing else took the screen, `last` while no later open began. */
 open(){moves++;opens++;const m=moves,o=opens;return {current:()=>m===moves,last:()=>o===opens};},
 /** Starts re-reading the open project: the answer may be used only while the returned check holds. */
 reread(){reads++;const m=moves,r=reads;return ()=>m===moves&&r===reads;},
};}
/** UX-14: a failed save is tried again by itself only when waiting can help: no answer, too many requests, a fault of the server. */
export const worthRetrying=(status?:number)=>status===undefined||status===408||status===429||status>=500;
