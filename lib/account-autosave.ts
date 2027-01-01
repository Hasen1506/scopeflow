/** Pure debounce & scheduling rules for Account page auto-save ('Your wording' and 'Business details'). */
export const ACCOUNT_AUTOSAVE_DEBOUNCE_MS = 2000;

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export function shouldScheduleAutoSave(input: {
  dirty: boolean;
  hasData: boolean;
  signedOut: boolean;
  checking: boolean;
  blocked?: boolean;
}): boolean {
  return Boolean(input.dirty && input.hasData && !input.signedOut && !input.checking && !input.blocked);
}

/**
 * Pure debounced scheduler used by Account auto-save and directly unit-tested with fake timers.
 * Resets its 2-second countdown on every call to `schedule()`, cancels cleanly on manual save or unmount.
 */
export function createDebouncedSaver(
  saveFn: () => void | Promise<void>,
  delayMs = ACCOUNT_AUTOSAVE_DEBOUNCE_MS,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    schedule() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void saveFn();
      }, delayMs);
    },
    cancel() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
    isPending() {
      return timer !== null;
    },
  };
}

/**
 * UX-05: one save at a time. A save asked for while one is on its way (Ctrl+S, or the timer of later typing)
 * runs right after it, with what is on the page then; it used to be dropped. `auto` is only true when every
 * waiting request was the timer's, so a save the owner pressed is confirmed as such.
 */
export function oneSaveAtATime() {
  type Save = (auto: boolean) => Promise<void>;
  let running: Promise<void> | null = null, waiting: {save: Save; auto: boolean} | null = null;
  return (save: Save, auto: boolean): Promise<void> => {
    if (running) { waiting = {save, auto: auto && (waiting?.auto ?? true)}; return running; }
    running = (async () => {
      let lastError: unknown;
      try {
        for (let next: typeof waiting = {save, auto}; next; next = waiting) {
          waiting = null;
          try { await next.save(next.auto); lastError = undefined; } catch (e) { lastError = e; }
        }
      } finally { running = null; }
      if (lastError !== undefined) throw lastError;
    })();
    return running;
  };
}
