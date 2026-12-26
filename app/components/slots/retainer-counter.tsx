'use client';
// Slot: RetainerCounter. Owner: WS-05 (implements it). Mounted by: WS-07 (client page), WS-09 (workspace).
// Retainer period usage against quotas: "11/12 posts used" per item for the current (or a given) period.
import type {RetainerView} from '@/lib/retainer';
import {monthName} from '@/lib/time';
import {tEn, type Translate} from '@/lib/i18n';
import styles from '../ws-05/ws-05.module.css';

export type RetainerCounterProps = {retainer: RetainerView | null | undefined; period?: string; title?: string; t?: Translate};

export default function RetainerCounter({retainer, period, t = tEn, title = t('retainer.thisMonth')}: RetainerCounterProps) {
  if (!retainer) return null;
  const p = retainer.periods.find(x => x.period === (period ?? retainer.current));
  if (!p) return <p className="fine retainer-counter">{t('retainer.none')}</p>;
  return (
    <div className={styles.counter + ' retainer-counter'} aria-label={`${title}: ${monthName(p.period, t.lang)}`}>
      <p className={styles.eyebrow}>{title} · {monthName(p.period, t.lang)}{p.closed_seq ? ` · ${t('retainer.closed')}` : ''}</p>
      {p.lines.map(l => (
        <div key={l.item_id} className={styles.counterRow} data-item={l.item_id}>
          <span>{l.title}{l.carried > 0 ? <span className="quiet"> ({t('retainer.carried', {count: l.carried})})</span> : null}</span>
          <strong className={l.over > 0 ? styles.over : ''}>{t('retainer.used', {used: l.used, allowed: l.allowance, unit: l.unit}).trim()}</strong>
          <meter min={0} max={Math.max(1, l.allowance)} value={Math.min(l.used, Math.max(1, l.allowance))} />
          {l.over > 0 && <span className={styles.over}>{t('retainer.over', {count: l.over})}{p.overage_cos.some(o => o.item_id === l.item_id) ? ` · ${p.overage_cos.filter(o => o.item_id === l.item_id).map(o => `CO-${o.seq} ${o.status}`).join(', ')}` : ''}</span>}
        </div>
      ))}
    </div>
  );
}
