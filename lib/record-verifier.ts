// The outside checker (public/contractlock-verify.mjs), typed for the app. The /verify page runs the
// very file people can download, so the two can never disagree.
import * as checker from '../public/contractlock-verify.mjs';
export type RecordCheckResult = {verdict: 'verified' | 'incomplete' | 'failed'; checks: {name: string; result: 'pass' | 'fail' | 'warn'; detail: string}[]};
export const verifyRecordFile = checker.verifyRecordFile as unknown as (record: unknown, options?: {keys?: {kid: string; x: string}[]; expect?: {count: number; head: string}}) => Promise<RecordCheckResult>;
