import type {ReactNode} from 'react';
import type {PageKey, WorkKey} from '@/lib/i18n/work';
import {PageSaid, PageWords} from './use-work';

// For pages made on the server: the page is sent in English and says itself again in the reader's language.
export const rich = (k: WorkKey | PageKey, parts?: Record<string, ReactNode>) => <PageWords k={k} parts={parts}/>;
export const w = rich;
/** A sentence from a shared list in lib/, such as what a plan includes. */
export const said = (text: string) => <PageSaid text={text}/>;
