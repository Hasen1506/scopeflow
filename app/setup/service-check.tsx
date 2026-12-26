'use client';
import {useState, type FormEvent} from 'react';
import {api} from '../ui';
import type {CheckState, ServiceCheck} from '@/lib/self-check';
import styles from './setup.module.css';
const WORD: Record<CheckState, string> = {broken: 'To fix', unsure: 'Try it yourself', off: 'Off', works: 'Works'};
/** What stops people comes first; then what to try, what is off, and what works. */
const order = (s: ServiceCheck) => (s.needed && s.state === 'broken' ? 0 : s.needed && s.state === 'off' ? 1 : s.state === 'broken' ? 2 : s.state === 'unsure' ? 3 : s.state === 'off' ? 4 : 5);
export function ServiceCheckPanel() {
  const [token, setToken] = useState(''), [mail, setMail] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [services, setServices] = useState<ServiceCheck[] | null>(null);
  async function check(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { const r = await api('/api/readiness', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token.trim()}, body: JSON.stringify(mail.trim() ? {mail_to: mail.trim()} : {})}); setServices(r.services); }
    catch (x) { setError((x as Error).message); }
    finally { setBusy(false); }
  }
  const blocking = services?.filter(s => order(s) <= 1).length ?? 0;
  return <>
    <form onSubmit={e => void check(e)} className="section-gap">
      <label>Operator token<input type="password" autoComplete="off" required minLength={16} value={token} onChange={e => setToken(e.target.value)} aria-describedby="token-note"/></label>
      <p id="token-note" className="fine">The SCOPEFLOW_ADMIN_TOKEN of this server, at least 16 characters. This page does not save it.</p>
      <label>Your email, for a test message (optional)<input type="email" autoComplete="email" value={mail} onChange={e => setMail(e.target.value)}/></label>
      <div className="actions"><button className="primary" disabled={busy}>{busy ? 'Checking…' : services ? 'Check again' : 'Check everything'}</button></div>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {services && <section className="section-gap" aria-labelledby="h-services" aria-live="polite">
      <h2 id="h-services">{blocking === 0 ? 'People can use the app.' : blocking === 1 ? 'One thing holds people back.' : `${blocking} things hold people back.`}</h2>
      <ul className={styles.list}>{[...services].sort((a, b) => order(a) - order(b)).map(s => <li key={s.id} data-service={s.id} data-state={s.state}>
        <span className={styles.state}>{WORD[s.state]}</span>
        <div><strong>{s.name}</strong><p>{s.say}</p>{s.fix && <p className="quiet">{s.fix}</p>}</div>
      </li>)}</ul>
    </section>}
  </>;
}
