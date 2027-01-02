import {EARLY_SCRIPT} from './early';
import {SESSION_HINT_KEY, themeScript} from './theme';

// The scripts the app itself writes into its pages. They are constants, so lib/csp.ts can allow them by their
// fingerprint; anything else inline needs the one-time mark of its own page, and a script slipped into a page has neither.

// Preview/dev-only compatibility guard: when embedded inside a host iframe bridge that defines window.fetch
// with a getter only (no setter), Next.js dev tooling (e.g. navigation-testing-lock.js) throws a TypeError
// when assigning window.fetch. Preserve the bridge getter while adding a safe delegating setter in dev only.
const devFetchCompatScript =
  process.env.NODE_ENV !== "production"
    ? "try{var _fd=Object.getOwnPropertyDescriptor(window,'fetch');if(_fd&&_fd.configurable&&_fd.get&&!_fd.set){var _fv=_fd.get.call(window);Object.defineProperty(window,'fetch',{configurable:true,enumerable:_fd.enumerable!==false,get:function(){return _fv;},set:function(v){if(typeof v==='function')_fv=v;}});}}catch(e){}"
    : "";

// Before first paint: applies the saved theme/mode (lib/theme.ts, no flash) and marks a returning signed-in
// owner, so the workspace heading shows without a layout shift. Then it asks for what the page needs (lib/early.ts).
export const SESSION_SCRIPT = `${devFetchCompatScript}${themeScript}try{if(localStorage.getItem('${SESSION_HINT_KEY}')==='1')document.documentElement.dataset.auth='in'}catch(e){}${EARLY_SCRIPT}`;
