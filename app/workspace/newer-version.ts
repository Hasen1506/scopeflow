import {api, type ApiError} from '../ui-core';
import {otherEdits} from '@/lib/other-edits';
import type {Version} from '@/lib/scope';

/** Saved from another tab, phone or program since this page was opened: the server's code for it. */
export const isNewer = (e: ApiError) => e.code === 'newer_version';
/** Loads the version saved elsewhere. The caller keeps the edits on screen and puts the message above them. */
export async function catchUp(active: Version): Promise<{versions: Version[]; message: string}> {
  const {versions} = await api(`/api/scopes/${active.project_id}`) as {versions: Version[]}, latest = versions[0];
  return {versions, message: `Version ${latest.version} was saved from another tab or device while you were editing. It changed ${otherEdits(active.content, latest.content)}. Your edits are still here and not saved: check them, then save them as version ${latest.version + 1}.`};
}
