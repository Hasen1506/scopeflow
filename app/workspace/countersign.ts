import type {CosignView} from '../trust-settings';
import type {CosignLink} from './types';

/** The people asked to countersign the approved version who have not signed yet, each with their own link. */
export const stillToSign=(links:CosignLink[],signed:Pick<CosignView,'cosigner_id'>[])=>links.filter(l=>!signed.some(s=>s.cosigner_id===l.cosigner_id));
