'use client';
import {useEffect, useRef, useState} from 'react';
import {toast} from './toast';
import {ArrowDown, ArrowUp, Plus, X} from 'lucide-react';
import {formatMoney, newId, type ClientInput, type Item} from '@/lib/scope';
import {amountProblem, parseQty, QTY_MAX, toLineTotal, toPerUnit, withLinePrice, withUnitPrice, type ScopeFieldCopy} from '@/lib/editor';
import {amountStep, itemsTotal, lineTotal} from '@/lib/money';
import {useWork} from './use-work';
import {describedBy, errorId, moveFocusTarget, rowName} from '@/lib/a11y';

/** R6: the browser reports an overflowing number ("1e400") as bad input with an empty value; treat it as
 *  Infinity so amountProblem shows "Max …" instead of nothing. */
export const badNumber = (el: HTMLInputElement) => el.validity?.badInput === true;
const num = (value: string, fallback: number) => (value === '' || Number.isNaN(Number(value)) ? fallback : Number(value));

const NEW_LINE: Omit<Item, 'id'> = {title: '', qty: 1, unit: '', price: null, acceptance: ''};

export function ItemsEditor({items: kept, currency, onChange, errorRef, copy, firstLine = false}: {items: Item[]; currency: string; onChange: (items: Item[]) => void; errorRef?: string; copy?: ScopeFieldCopy; firstLine?: boolean}) {
  // NL-30: a new agreement starts with one empty line to write on. It is only shown: it becomes a deliverable when
  // something is typed in it, so an untouched form is still an empty one (nothing to keep, nothing to ask about).
  // It gets its id then, and keeps its place on the page (`born`), so the field being typed in is not swapped out.
  const {w, say} = useWork();
  const spare = kept.length === 0 && firstLine, items = spare ? [{...NEW_LINE, id: 'spare'}] : kept;
  const [born, setBorn] = useState('');
  const replace = (index: number, item: Item) => {
    if (!spare) return onChange(items.map((x, i) => (i === index ? item : x)));
    const id = newId(); setBorn(id); onChange([{...item, id}]);
  };
  const update = (index: number, patch: Partial<Item>) => replace(index, {...items[index], ...patch});
  // R4-02: rows priced per unit. A row with a unit_price always is; an emptied unit-price field keeps its row here
  // so the field does not jump back to a line total while the owner retypes it.
  const [perUnit, setPerUnit] = useState<ReadonlySet<string>>(() => new Set(items.filter(i => i.unit_price != null).map(i => i.id)));
  const unitMode = (i: Item) => i.unit_price != null || perUnit.has(i.id);
  const setMode = (id: string, on: boolean) => setPerUnit(s => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const root = useRef<HTMLFieldSetElement>(null);
  const [moved, setMoved] = useState('');
  // UX-C44: after a move, focus stays on a move button of the moved row (the pressed one can become disabled at
  // the top or bottom), and the new position is announced.
  const move = (index: number, by: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    onChange(next);
    const to = index + by, target = moveFocusTarget(to, next.length, by < 0 ? 'up' : 'down');
    setMoved(w('{item} moved to position {n} of {m}.', {item: item.title || w('Deliverable'), n: to + 1, m: next.length}));
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-move="${item.id}:${target}"]`)?.focus());
  };
  // A3: removing a row keeps keyboard focus in the list: on the next row's title, else the previous one, else "Add deliverable".
  // X3: the latest list, so Undo puts the row back into what is there now (not a stale copy).
  // Updated after render (react-hooks/refs forbids writing a ref during render).
  const latest = useRef(kept);
  useEffect(() => { latest.current = kept; }, [kept]);
  const remove = (index: number) => {
    const removed = items[index];
    const next = items.filter((_, i) => i !== index);
    onChange(next);
    setBorn('');
    toast(removed.title.trim() ? w('Removed “{item}”.', {item: removed.title.trim()}) : w('Removed an untitled deliverable.'), {action: {label: w('Undo'), onClick: () => { const cur = latest.current; if (cur.some(x => x.id === removed.id)) return; const back = [...cur]; back.splice(Math.min(index, back.length), 0, removed); onChange(back); requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-item-title="${removed.id}"]`)?.focus()); }}});
    const target = next[index] ?? next[index - 1];
    requestAnimationFrame(() => (target ? root.current?.querySelector<HTMLElement>(`[data-item-title="${target.id}"]`) : root.current?.querySelector<HTMLElement>('[data-add-item]'))?.focus());
  };
  // R4-02: the same line totals as the client page and feeCheck (qty × unit_price when a unit price is set).
  const {total, priced: pricedCount, unpriced} = itemsTotal(items, currency);
  const deliverablePh = say(copy?.deliverablePlaceholder ?? 'e.g. Homepage design');
  const unitPh = say(copy?.unitPlaceholder ?? 'pages, concepts…');
  const acceptPh = say(copy?.acceptancePlaceholder ?? 'e.g. Approved in Figma/staging, source files delivered');
  return (
    <fieldset ref={root} className="items deliverables" data-scope-field="items" aria-describedby={errorRef}>
      <legend><span className="deliverables-title">{w('Deliverables')}</span>{kept.length > 0 && <span className="count-chip">{w(items.length === 1 ? '{n} deliverable' : '{n} deliverables', {n: items.length})}</span>}<span className="quiet deliverables-hint">{w('Each one is tracked across versions and change orders.')}</span></legend>
      {items.length === 0 && <p className="fine">{w('No deliverables yet. Add each thing you will hand over.')}</p>}
      {items.map((item, index) => (
        <div className="item-row" key={item.id === born ? 'spare' : item.id}>
          <div className="item-main">
            <span className="item-num" aria-hidden="true">{index + 1}</span>
            <span className="item-mobile-label" aria-hidden="true">{w('Deliverable {n}', {n: index + 1})}</span>
            <input data-item-title={item.id} aria-label={w('Deliverable {n}', {n: index + 1})} placeholder={deliverablePh} maxLength={200} value={item.title} onChange={e => update(index, {title: e.target.value})} />
            {!spare && <div className="item-tools">
              <button type="button" className="icon" data-move={`${item.id}:up`} aria-label={w('Move {item} up', {item: item.title || w('untitled item {n}', {n: index + 1})})} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
              <button type="button" className="icon" data-move={`${item.id}:down`} aria-label={w('Move {item} down', {item: item.title || w('untitled item {n}', {n: index + 1})})} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
              <button type="button" className="icon" aria-label={w('Remove {item}', {item: rowName(items.map(x => x.title), index, w('untitled item'))})} onClick={() => remove(index)}><X size={15} /></button>
            </div>}
          </div>
          <div className="item-meta">
            <label className="item-meta-field"><span className="item-meta-label">{w('Qty')}</span><QtyInput value={item.qty} onChange={qty => update(index, {qty})} /></label>
            <label className="item-meta-field"><span className="item-meta-label">{w('Unit')}</span><input maxLength={40} placeholder={unitPh} value={item.unit} onChange={e => update(index, {unit: e.target.value})} /></label>
            <PriceField item={item} name={rowName(items.map(x => x.title), index, w('untitled item'))} currency={currency} perUnit={unitMode(item)}
              onLine={price => replace(index, withLinePrice(item, price))} onUnit={unit => replace(index, withUnitPrice(item, unit))}
              onMode={on => { const next = on ? toPerUnit(item, currency) : toLineTotal(item, currency); if (!next) return; setMode(item.id, on); replace(index, next); }} />
          </div>
          <label className="item-accept"><span className="item-meta-label">{w('Done when')}</span><input data-item-accept={item.id} maxLength={1000} placeholder={acceptPh} value={item.acceptance} onChange={e => update(index, {acceptance: e.target.value})} /></label>
        </div>
      ))}
      <div className="small-title items-foot">
        <button type="button" className="secondary" data-add-item="" onClick={() => {
          if (!spare) return onChange([...items, {id: newId(), ...NEW_LINE}]);
          replace(0, items[0]); root.current?.querySelector<HTMLElement>('[data-item-title]')?.focus();
        }}><Plus size={16} />{w('Add deliverable')}</button>
        <span className="sr-only" role="status" aria-atomic="true">{moved}</span>
        {pricedCount > 0 && <span className="fine items-total-note">{w('Itemised total: {amount}', {amount: formatMoney(total, currency)})}{unpriced ? ` (${w('{n} unpriced', {n: unpriced})})` : ''}</span>}
      </div>
    </fieldset>
  );
}

/**
 * R4-02: one price field per row. A line total ("Price", for all of the qty) or, per unit, "Price each" with the
 * line total it makes shown under it (no "unit" in these names: the row's Unit field keeps its label to itself). The switch keeps the money the same; it is offered per unit only when the
 * line total divides exactly by the qty, so switching never changes what the client pays.
 */
export function PriceField({item, name, currency, perUnit, onLine, onUnit, onMode}: {item: Item; name: string; currency: string; perUnit: boolean; onLine: (price: number | null) => void; onUnit: (unit: number | null) => void; onMode: (perUnit: boolean) => void}) {
  const {w, say} = useWork();
  const value = perUnit ? item.unit_price : item.price, what = perUnit ? 'Price each' : 'Price';
  // R5-04: the field keeps exactly what was typed ("1e400" stays "1e400" with its inline error); the item gets the
  // parsed number, and nothing that renders it throws (computable / feeCheck / itemsTotal never throw).
  const [raw, setRaw] = useState(value == null ? '' : String(value)), [seen, setSeen] = useState(value);
  const parse = (r: string) => (r === '' ? null : num(r, 0));
  if (!Object.is(value, seen)) { setSeen(value); if (!Object.is(parse(raw), value ?? null)) setRaw(value == null ? '' : String(value)); }
  const problem = amountProblem(value, currency, what), id = errorId((perUnit ? 'unit_price-' : 'price-') + item.id), hint = errorId('price-mode-' + item.id);
  let line: number | null = null;
  try { line = lineTotal(item, currency); } catch { /* shown as a field problem on save */ }
  const canPerUnit = !perUnit && item.qty > 1 && toPerUnit(item, currency) != null;
  const note = perUnit ? (line != null ? w('= {amount} for {n}', {amount: formatMoney(line, currency), n: item.qty}) : `× ${item.qty}`) : item.qty > 1 ? w('Total for all {n}', {n: item.qty}) : '';
  return (
    <div className="price-cell">
      <label className="item-meta-field"><span className="item-meta-label">{perUnit ? w('Price each ({cur})', {cur: currency}) : w('Price ({cur})', {cur: currency})}</span>
        <input type="number" min={0} step={amountStep(currency)} placeholder={w('optional')} value={raw} aria-invalid={!!problem} aria-describedby={describedBy(!!problem && id, !!note && hint)}
          onChange={e => { setRaw(e.target.value); const v = badNumber(e.target) ? Infinity : parse(e.target.value); setSeen(v); if (perUnit) onUnit(v); else onLine(v); }} />
      </label>
      {problem && <span id={id} className="error-text">{say(problem)}</span>}
      {(note || perUnit || canPerUnit) && <span className="fine price-mode">
        {note && <span id={hint}>{note}</span>}
        {perUnit ? <button type="button" className="link-button" aria-label={w('Enter a line total for {item}', {item: name})} onClick={() => onMode(false)}>{w('Enter a line total')}</button>
          : canPerUnit ? <button type="button" className="link-button" aria-label={w('Price {item} each', {item: name})} onClick={() => onMode(true)}>{w('Price each')}</button> : null}
      </span>}
    </div>
  );
}

/** UX-C37: the field keeps what is typed, so clearing it to type a new number does not snap back to 1. The item
 *  keeps its last valid quantity while the field is empty; on blur an empty or invalid field shows that value again. */
export function QtyInput({value, onChange}: {value: number; onChange: (qty: number) => void}) {
  const [raw, setRaw] = useState(String(value));
  const [seen, setSeen] = useState(value);
  // The item changed from outside (undo, template, AI draft): show the new quantity.
  if (value !== seen) { setSeen(value); if (parseQty(raw) !== value) setRaw(String(value)); }
  return <input type="number" min={1} max={QTY_MAX} step={1} inputMode="numeric" value={raw}
    onChange={e => { setRaw(e.target.value); const q = parseQty(e.target.value); if (q != null && q !== value) { setSeen(q); onChange(q); } }}
    onBlur={() => setRaw(String(parseQty(raw) ?? value))} />;
}

export function ClientInputsEditor({inputs, onChange, copy}: {inputs: ClientInput[]; onChange: (inputs: ClientInput[]) => void; copy?: ScopeFieldCopy}) {
  const update = (index: number, patch: Partial<ClientInput>) => onChange(inputs.map((x, i) => (i === index ? {...x, ...patch} : x)));
  const {w, say} = useWork(), inputPh = say(copy?.clientInputPlaceholder ?? 'e.g. Final copy for every page');
  const nameOf = (i: number) => rowName(inputs.map(x => x.title), i, w('untitled client input'));
  const sideLabel = copy?.kind === 'rental' ? w('Landlord / Tenant provides') : copy?.kind === 'event' ? w('Host / Vendor provides') : copy?.kind === 'renovation' ? w('Owner provides') : w('Client provides');
  return (
    <fieldset className="items" data-scope-field="client_inputs">
      <legend>{sideLabel} <span className="quiet">· {w('late inputs move the delivery date on the record')}</span></legend>
      {inputs.map((input, index) => (
        <div className="input-row" key={input.id}>
          <input aria-label={w('Client input {n}', {n: index + 1})} placeholder={inputPh} maxLength={200} value={input.title} onChange={e => update(index, {title: e.target.value})} />
          <input aria-label={w('Due date for {item}', {item: nameOf(index)})} type="date" value={input.due} onChange={e => update(index, {due: e.target.value})} />
          <button type="button" className="icon" aria-label={w('Remove {item}', {item: nameOf(index)})} onClick={() => onChange(inputs.filter((_, i) => i !== index))}><X size={15} /></button>
        </div>
      ))}
      <button type="button" className="secondary" data-add-client-input="" onClick={() => onChange([...inputs, {id: newId('c'), title: '', due: ''}])}><Plus size={16} />{w('Add item needed')}</button>
    </fieldset>
  );
}
