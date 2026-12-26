'use client';
import {useCallback, useEffect, useState} from 'react';
import {api, post} from '../ui-core';
import {readyToKeep, type Ready} from '@/lib/shrink-image';
import type {SideView} from '@/lib/side-record-server';
import type {SideFile, SideKind} from '@/lib/side-record';

export type Side = {
  view: SideView | null; error: string; busy: boolean;
  reload: () => Promise<void>;
  /** Adds one entry. False when it was not saved; `error` then says why. */
  add: (kind: SideKind, payload: unknown, requestId: string) => Promise<boolean>;
  /** Sends the copies one after another; what already arrived is not sent twice when it is tried again. */
  upload: (files: Ready[], onSent: (n: number) => void) => Promise<SideFile[] | null>;
};

/** One project's photos, messages and questions, for the owner. */
export function useSide(projectId: string, signal = 0): Side {
  const path = `/api/scopes/${projectId}/side`;
  const [view, setView] = useState<SideView | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [sent] = useState(() => new Map<Ready, SideFile>());
  const reload = useCallback(async () => { try { setView(await api(path)); setError(''); } catch (e) { setError((e as Error).message); } }, [path]);
  useEffect(() => { let live = true; api(path).then(v => { if (live) setView(v); }, e => { if (live) setError((e as Error).message); }); return () => { live = false; }; }, [path, signal]);
  const add = useCallback(async (kind: SideKind, payload: unknown, requestId: string) => {
    setBusy(true); setError('');
    try { setView((await api(path, post({kind, payload, request_id: requestId}))).side); return true; }
    catch (e) { setError((e as Error).message); if ((e as {status?: number}).status === 409) api(path).then(setView, () => undefined); return false; }
    finally { setBusy(false); }
  }, [path]);
  const upload = useCallback(async (files: Ready[], onSent: (n: number) => void) => {
    setBusy(true); setError('');
    try {
      const out: SideFile[] = [];
      for (const [i, f] of files.entries()) {
        onSent(i + 1);
        let kept = sent.get(f);
        if (!kept) {
          const r = await api(`/api/side-files?project=${encodeURIComponent(projectId)}&name=${encodeURIComponent(f.name)}`, {method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: f.blob});
          kept = {...r.file, sha256: f.sha256} as SideFile; sent.set(f, kept);
        }
        out.push(kept);
      }
      return out;
    } catch (e) { setError((e as Error).message); return null; } finally { setBusy(false); }
  }, [projectId, sent]);
  return {view, error, busy, reload, add, upload};
}

/** Picked files made ready on this device; what cannot be kept is named, not silently dropped. */
export async function readyFiles(files: File[], say: {type: (name: string) => string; size: (name: string) => string}) {
  const ready: Ready[] = [], left: string[] = [];
  for (const f of files) { const r = await readyToKeep(f); if ('why' in r) left.push(say[r.why](f.name)); else ready.push(r); }
  return {ready, left};
}
