import {toast as raw} from 'sonner';
import {sayNow} from './use-work';

type Opts = Parameters<typeof raw.success>[1];
/** The pop-up messages, said in the reader's language when the words are known (lib/i18n/work.ts). */
export const toast = Object.assign((text: string, opts?: Opts) => raw(sayNow(text), opts), {
  success: (text: string, opts?: Opts) => raw.success(sayNow(text), opts),
  info: (text: string, opts?: Opts) => raw.info(sayNow(text), opts),
  error: (text: string, opts?: Opts) => raw.error(sayNow(text), opts),
});
