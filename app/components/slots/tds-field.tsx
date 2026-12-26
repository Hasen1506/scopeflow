'use client';
// Slot: TdsField. Owner: WS-03 (implements it). Mounted by: WS-09 (workspace); used by app/invoice-panel.tsx.
// TDS section and rate for a project or invoice (H19, plan §9.4). Never defaulted: "No TDS" until the
// owner picks a section AND types a rate. The s.393 table (with the old 194J/194C labels) is shown for
// reference with the CA banner; picking a section does not fill the rate.
import {useId} from 'react';
import {useWork} from '@/app/use-work';
import styles from '../ws03-slots.module.css';
import {TDS_BANNER, TDS_TABLE, type TdsSection} from '@/lib/tds';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';

export type TdsValue = {section_2025: TdsSection; legacy_label?: string | null; rate_pct: number; base?: 'taxable_value'} | null;
export type TdsFieldProps = {value: TdsValue; onChange: (v: TdsValue) => void; disabled?: boolean; label?: string};

const NONE_VALUE = '__none__';

export default function TdsField({value, onChange, disabled, label}: TdsFieldProps) {
  const id = useId(), {w, say} = useWork();
  const info = value ? TDS_TABLE.find(t => t.section === value.section_2025) : null;
  const selectVal = value?.section_2025 ?? NONE_VALUE;

  const handleSectionChange = (next: string) => {
    if (next === NONE_VALUE) {
      onChange(null);
      return;
    }
    onChange({
      section_2025: next as TdsSection,
      rate_pct: value?.rate_pct ?? 0,
      base: 'taxable_value',
    });
  };

  return (
    <div className={styles.box}>
      <div className={styles.row}>
        <div className={styles.field}>
          <span id={id + '-sl'} className={styles.fieldLabel}>{label ?? w('TDS the client will deduct')}</span>
          <Select value={selectVal} onValueChange={handleSectionChange} disabled={disabled}>
            <SelectTrigger aria-labelledby={id + '-sl'} className="w-full">
              <SelectValue placeholder={w('No TDS')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE_VALUE}>{w('No TDS (not applicable)')}</SelectItem>
              {TDS_TABLE.map(t => (
                <SelectItem key={t.section} value={t.section}>
                  {t.section === 'other'
                    ? w('Another section')
                    : `s.${t.section.replace(/-.*/, '')} ${t.title}${t.legacy ? ` (old ${t.legacy})` : ''}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {value && (
          <label className={styles.field} htmlFor={id + '-r'}>
            <span className={styles.fieldLabel}>{w('TDS rate (%)')}</span>
            <input
              id={id + '-r'}
              type="number"
              min={0.01}
              max={30}
              step="0.01"
              inputMode="decimal"
              required
              disabled={disabled}
              placeholder={info?.statutory_rate ? `e.g. ${info.statutory_rate}` : 'e.g. 10'}
              value={value.rate_pct || ''}
              onChange={e => onChange({...value, rate_pct: Number(e.target.value) || 0})}
            />
          </label>
        )}
      </div>
      {value && info && (
        <p className="fine flush">
          {info.title}: {info.example}.
          {info.statutory_rate !== null ? ` ${info.threshold ? w('Statutory table rate is {n}% above {limit}.', {n: info.statutory_rate, limit: info.threshold}) : w('Statutory table rate is {n}%.', {n: info.statutory_rate})}` : ''} {w('Calculated on taxable value (GST excluded).')}
        </p>
      )}
      <details className={styles.details}>
        <summary className={styles.summary}>{w('TDS sections reference (Income-tax Act 2025, s.393)')}</summary>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{w('Section')}</th>
                <th>{w('Old')}</th>
                {/* The rate comes before the long description, so it is on the screen of a phone. */}
                <th>{w('Rate')}</th>
                <th>{w('For')}</th>
              </tr>
            </thead>
            <tbody>
              {TDS_TABLE.filter(t => t.section !== 'other').map(t => (
                <tr key={t.section}>
                  <td>{t.section}</td>
                  <td>{t.legacy}</td>
                  <td>{t.statutory_rate}%</td>
                  <td>{t.title} ({t.example})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <p className={styles.banner} role="note">{say(TDS_BANNER)}</p>
    </div>
  );
}
