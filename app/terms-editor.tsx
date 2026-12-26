'use client';
import {Fragment, useState} from 'react';
import {Plus, X} from 'lucide-react';
import {currencyList} from '@/lib/currency';
import {amountStep, computable, fxLine, schedule, totals} from '@/lib/money';
import {formatMoney, newId, type Fx, type Milestone, type RevisionBank, type Scope} from '@/lib/scope';
import {rowName} from '@/lib/a11y';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';

// Editors for optional payment & change terms: payment schedule (milestones),
// second currency at a fixed exchange rate, and a revision bank (hours or budget).

const num = (v: string) => (v === '' || Number.isNaN(Number(v)) ? NaN : Number(v));

export function MilestonesEditor({scope, onChange}: {scope: Scope; onChange: (m: Milestone[] | undefined) => void}) {
  const list = scope.milestones ?? [];
  const sum = Math.round(list.reduce((a, m) => a + (Number.isFinite(m.pct) ? m.pct : 0), 0) * 100) / 100;
  const total = totals(computable(scope)).total;
  const lines = schedule({milestones: list.map(m => ({...m, pct: Number.isFinite(m.pct) ? m.pct : 0}))}, total);
  const balanced = Math.abs(sum - 100) <= 0.01;
  const remaining = Math.max(0, Math.round((100 - sum) * 100) / 100);

  const nextTitle = () => {
    const used = new Set(list.map(m => m.title.trim().toLowerCase()));
    if (!used.has('on delivery')) return 'On delivery';
    let n = list.length + 1;
    while (used.has(`milestone ${n}`)) n++;
    return `Milestone ${n}`;
  };

  const addMilestone = () => {
    if (!list.length) return onChange([{id: newId('m'), title: 'On signature', pct: 100, due: ''}]);
    if (remaining > 0) return onChange([...list, {id: newId('m'), title: nextTitle(), pct: remaining, due: ''}]);
    const last = list[list.length - 1];
    const lastPct = Number.isFinite(last.pct) ? last.pct : 0;
    const keep = Math.round(lastPct * 50) / 100;
    onChange([
      ...list.slice(0, -1),
      {...last, pct: keep},
      {id: newId('m'), title: nextTitle(), pct: Math.round((lastPct - keep) * 100) / 100, due: ''},
    ]);
  };

  const applyPreset = (parts: {title: string; pct: number}[]) => {
    onChange(parts.map(p => ({id: newId('m'), title: p.title, pct: p.pct, due: ''})));
  };

  const titles = list.map(m => m.title);
  const nameOf = (i: number) => rowName(titles, i, 'untitled milestone');
  const update = (i: number, patch: Partial<Milestone>) => onChange(list.map((m, j) => (j === i ? {...m, ...patch} : m)));
  const remove = (i: number) => {
    const next = list.filter((_, j) => j !== i);
    onChange(next.length ? next : undefined);
  };
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <fieldset className="items terms-fieldset">
      <legend>
        Payment schedule <span className="quiet">· split the total into stages (must total 100%)</span>
      </legend>
      <p className="fine flush terms-help">
        Break payments into clear milestones — e.g. booking advance now, balance only on safe delivery or handover.
      </p>
      {list.map((m, i) => {
        const short = m.title.trim().length < 2 && editing !== m.id;
        const errId = `milestone-title-err-${m.id}`;
        const computedAmt = balanced ? formatMoney(lines[i]?.amount ?? 0, scope.currency) : '—';
        return (
          <Fragment key={m.id}>
            <div className="terms-card milestone-card">
              <div className="terms-card-top">
                <label className="item-meta-field terms-stage-field">
                  <span className="item-meta-label">Stage {i + 1} · When this part is paid</span>
                  <input
                    aria-label={`Milestone ${i + 1} title`}
                    placeholder={i === 0 ? 'e.g. Booking advance' : 'e.g. On safe delivery'}
                    maxLength={120}
                    value={m.title}
                    aria-invalid={short || undefined}
                    aria-describedby={short ? errId : undefined}
                    onFocus={() => setEditing(m.id)}
                    onBlur={() => setEditing(null)}
                    onChange={e => update(i, {title: e.target.value})}
                  />
                </label>
                <div className="terms-amount-box">
                  <span className="item-meta-label">Amount</span>
                  <strong className="terms-amount-val">{computedAmt}</strong>
                </div>
                <button
                  type="button"
                  className="icon terms-remove-btn"
                  aria-label={`Remove ${nameOf(i)}`}
                  onClick={() => remove(i)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="terms-card-grid two-even">
                <label className="item-meta-field">
                  <span className="item-meta-label">Share of total (%)</span>
                  <input
                    aria-label={`Share for ${nameOf(i)} (%)`}
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    inputMode="decimal"
                    placeholder="e.g. 30"
                    value={Number.isFinite(m.pct) ? m.pct : ''}
                    onChange={e => update(i, {pct: num(e.target.value)})}
                  />
                </label>
                <label className="item-meta-field">
                  <span className="item-meta-label">Due date (optional)</span>
                  <input
                    aria-label={`Due date for ${nameOf(i)}`}
                    type="date"
                    value={m.due}
                    onChange={e => update(i, {due: e.target.value})}
                  />
                </label>
              </div>
            </div>
            {short && <span className="error-text" id={errId}>Name milestone {i + 1} (at least 2 characters).</span>}
          </Fragment>
        );
      })}
      <div className="items-foot">
        <button type="button" className="secondary" onClick={addMilestone}>
          <Plus size={16} />Add milestone
        </button>
        {list.length === 0 && (
          <div className="terms-presets">
            <span className="fine flush">Quick splits:</span>
            <button
              type="button"
              className="help-link"
              onClick={() => applyPreset([{title: 'Booking advance', pct: 30}, {title: 'On delivery / handover', pct: 70}])}
            >
              30% / 70%
            </button>
            <button
              type="button"
              className="help-link"
              onClick={() => applyPreset([{title: 'On signature', pct: 50}, {title: 'On completion', pct: 50}])}
            >
              50% / 50%
            </button>
            <button
              type="button"
              className="help-link"
              onClick={() =>
                applyPreset([
                  {title: 'Booking advance', pct: 30},
                  {title: 'Mid-way check', pct: 50},
                  {title: 'Final handover', pct: 20},
                ])
              }
            >
              30% / 50% / 20%
            </button>
          </div>
        )}
        {list.length > 0 && (
          <span className={Math.abs(sum - 100) > 0.01 ? 'warn-text' : 'fine'}>
            Adds up to {sum}%
            {Math.abs(sum - 100) > 0.01 ? ' (needs 100%)' : ''}
            {scope.deposit_pct ? ' · clear the deposit above to use milestones' : ''}
            {sum > 100.01 ? ' · lower a share to bring it to 100%' : ''}
            {!balanced && list.length > 0 ? ' · amounts show once it adds up to 100%' : ''}
          </span>
        )}
      </div>
    </fieldset>
  );
}

export function FxEditor({scope, onChange}: {scope: Scope; onChange: (fx: Fx | undefined) => void}) {
  const fx = scope.fx;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const target = fx?.currency ?? (scope.currency === 'INR' ? 'USD' : 'INR');

  async function fetchRate(currency: string) {
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/fx/public?from=${encodeURIComponent(scope.currency)}&to=${encodeURIComponent(currency)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Rate unavailable. Click “Enter a rate myself” to type one.');
      onChange({currency, rate: d.rate, as_of: d.as_of, source: d.source});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const set = (patch: Partial<Fx>) => {
    setError('');
    onChange({
      currency: target,
      rate: fx?.rate ?? NaN,
      as_of: fx?.as_of ?? todayIso(),
      source: fx?.source ?? 'Agreed rate',
      ...patch,
    });
  };

  const total = totals(computable(scope)).total;
  const convertedPreview = fx ? fxLine({...scope, fx}, total) : '';

  return (
    <fieldset className="items terms-fieldset">
      <legend>
        Second currency <span className="quiet">· optional: show an equivalent total locked at signing</span>
      </legend>
      <p className="fine flush terms-help">
        Useful for NRI/cross-border deals — locks the exchange rate in writing so currency swings don’t cause disputes later.
      </p>
      {!fx ? (
        <div className="actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => fetchRate(target)}>
            {busy ? 'Fetching…' : `Show amounts in ${target} at today’s rate`}
          </button>
          <button type="button" className="secondary" onClick={() => set({})}>
            Enter a rate myself
          </button>
        </div>
      ) : (
        <div className="terms-card">
          <div className="terms-card-top">
            <div className="terms-card-grid two-even" style={{flex: 1}}>
              <div className="item-meta-field">
                <span className="item-meta-label">Second currency</span>
                <Select value={fx.currency} onValueChange={v => set({currency: v})}>
                  <SelectTrigger aria-label="Second currency" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currencyList
                      .filter(c => c.code !== scope.currency)
                      .map(c => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.code} · {c.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="item-meta-field">
                <span className="item-meta-label">
                  Rate ({fx.currency} per 1 {scope.currency})
                </span>
                <input
                  aria-label={`${fx.currency} per ${scope.currency}`}
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  placeholder={scope.currency === 'INR' && fx.currency === 'USD' ? 'e.g. 0.0117' : 'e.g. 85.5'}
                  value={Number.isFinite(fx.rate) ? fx.rate : ''}
                  onChange={e => set({rate: num(e.target.value)})}
                />
              </label>
            </div>
            <button
              type="button"
              className="icon terms-remove-btn"
              aria-label="Remove second currency"
              onClick={() => onChange(undefined)}
            >
              <X size={15} />
            </button>
          </div>
          <div className="terms-card-grid two-even">
            <label className="item-meta-field">
              <span className="item-meta-label">Rate date</span>
              <input
                aria-label="Rate date"
                type="date"
                value={fx.as_of}
                onChange={e => set({as_of: e.target.value})}
              />
            </label>
            <label className="item-meta-field">
              <span className="item-meta-label">Rate source</span>
              <input
                aria-label="Rate source"
                maxLength={80}
                placeholder="e.g. RBI / ECB / Agreed rate"
                value={fx.source}
                onChange={e => set({source: e.target.value})}
              />
            </label>
          </div>
          <p className="fine flush">
            {convertedPreview ? (
              <>
                <strong>{convertedPreview}</strong> ·{' '}
              </>
            ) : (
              <>Enter how much 1 {scope.currency} equals in {fx.currency}. · </>
            )}
            <button type="button" className="help-link" disabled={busy} onClick={() => fetchRate(fx.currency)}>
              {busy ? 'Fetching…' : 'Use today’s reference rate'}
            </button>
          </p>
        </div>
      )}
      {error && <span className="error-text" role="alert">{error}</span>}
    </fieldset>
  );
}

export function RevisionBankEditor({scope, onChange}: {scope: Scope; onChange: (b: RevisionBank | undefined) => void}) {
  const b = scope.revision_bank;
  const set = (patch: Partial<RevisionBank>) => {
    const next = {
      unit: b?.unit ?? 'hours',
      amount: b?.amount ?? 5,
      ...(b?.overage_rate !== undefined ? {overage_rate: b.overage_rate} : {}),
      ...patch,
    } as RevisionBank;
    if (next.unit === 'money' || next.overage_rate === undefined || Number.isNaN(next.overage_rate)) {
      delete next.overage_rate;
    }
    onChange(next);
  };
  return (
    <fieldset className="items terms-fieldset">
      <legend>
        Revision bank <span className="quiet">· optional: cap extra edits by hours or budget</span>
      </legend>
      <p className="fine flush terms-help">
        Best for creative, tech, or renovation work — sets a fixed pool of revision hours/budget and a clear hourly rate if extra changes are requested.
      </p>
      {!b ? (
        <button type="button" className="secondary" onClick={() => set({})}>
          <Plus size={16} />Add a revision bank
        </button>
      ) : (
        <div className="terms-card">
          <div className="terms-card-top">
            <div className={`terms-card-grid ${b.unit === 'hours' ? 'three-even' : 'two-even'}`} style={{flex: 1}}>
              <div className="item-meta-field">
                <span className="item-meta-label">Tracked by</span>
                <Select value={b.unit} onValueChange={v => set({unit: v as RevisionBank['unit']})}>
                  <SelectTrigger aria-label="Revision bank unit" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hours">Hours</SelectItem>
                    <SelectItem value="money">Budget ({scope.currency})</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="item-meta-field">
                <span className="item-meta-label">
                  {b.unit === 'hours' ? 'Hours included' : `Budget included (${scope.currency})`}
                </span>
                <input
                  aria-label={b.unit === 'hours' ? 'Hours included' : 'Budget included'}
                  type="number"
                  min={0}
                  step={b.unit === 'hours' ? '0.25' : amountStep(scope.currency)}
                  value={Number.isFinite(b.amount) ? b.amount : ''}
                  onChange={e => set({amount: num(e.target.value)})}
                />
              </label>
              {b.unit === 'hours' && (
                <label className="item-meta-field">
                  <span className="item-meta-label">Extra rate / hr ({scope.currency})</span>
                  <input
                    aria-label={`Overage rate per hour (${scope.currency})`}
                    placeholder="optional"
                    type="number"
                    min={0}
                    step={amountStep(scope.currency)}
                    value={b.overage_rate ?? ''}
                    onChange={e => set({overage_rate: e.target.value === '' ? undefined : num(e.target.value)})}
                  />
                </label>
              )}
            </div>
            <button
              type="button"
              className="icon terms-remove-btn"
              aria-label="Remove revision bank"
              onClick={() => onChange(undefined)}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </fieldset>
  );
}
