'use client';
import Link from 'next/link';
import {useEffect, useState} from 'react';
import {Header, api} from '../../ui';
import {ArrowLeft} from 'lucide-react';
import {MODE_LABEL, featuresFor, type Feature, type Mode} from '@/lib/mode-core';
import {useAuth} from '@/lib/auth/client';
// SF-17: "All features". Every feature, in the order of the workspace's mode. A mode never
// removes anything from this list; it only changes what comes first.
export default function AllFeatures() {
  const {user: fbUser, loading: authLoading} = useAuth();
  const [mode, setMode] = useState<Mode>('freelancer'), [features, setFeatures] = useState<Feature[]>(featuresFor('freelancer'));
  useEffect(() => {
    if (authLoading) return;
    let live = true;
    api('/api/workspace/mode').then(r => { if (!live) return; setMode(r.mode); setFeatures(r.features); }, () => {/* signed out: the default order */});
    return () => { live = false; };
  }, [authLoading, fbUser?.uid]);
  return <><Header/><main id="content" tabIndex={-1} className="review-shell policy"><section className="editor">
    <Link className="back-link" href="/account"><ArrowLeft size={15} aria-hidden="true"/>Settings</Link><h1>All features</h1>
    <p className="lead">Ordered for {MODE_LABEL[mode]} mode. <Link className="help-link" href="/account#h-mode">Change mode</Link></p>
    <ol className="bullets section-gap" aria-label="All features" data-mode={mode}>
      {features.map(f => <li key={f.id} data-feature={f.id}><Link className="help-link" href={f.href}>{f.title}</Link> <span className="quiet">· {f.group} · {f.description}</span></li>)}
    </ol>
  </section></main></>;
}
