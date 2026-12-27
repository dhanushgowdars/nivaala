import { useRef, useState, type ReactNode } from 'react';
import { inr } from './words.ts';

const STEPS = [-100, -10, 10, 100];
/** An amount in rupees: typed, or moved in steps of ₹10 and ₹100. It is counted in paise, as the server counts, so no step leaves a trail of
 * decimals. A step stops at what is allowed and says so. A typed amount above it is refused with the reason and never changed. */
export function AmountField({ name = 'budget', label, value, min = 1, max, tooMuch, optional, children }: { name?: string, label: ReactNode, value?: number | null, min?: number, max?: number,
  /** Why more than `max` is not possible. */ tooMuch?: string, optional?: boolean, children?: ReactNode }) {
  const box = useRef<HTMLInputElement>(null), [note, setNote] = useState('');
  const check = (el: HTMLInputElement) => {
    const n = Number(el.value), empty = !el.value.trim();
    el.setCustomValidity(empty ? '' : !Number.isFinite(n) || n < min || n <= 0 ? `Enter an amount from ${inr(min)}${max === undefined ? '' : ` to ${inr(max)}`}.` : max !== undefined && n > max ? tooMuch ?? `Enter an amount from ${inr(min)} to ${inr(max)}.` : '');
  };
  const move = (by: number) => {
    const el = box.current!, now = Math.round((Number(el.value) || 0) * 100), wanted = now + by * 100, next = Math.max(min * 100, max === undefined ? wanted : Math.min(wanted, Math.round(max * 100)));
    el.value = String(next / 100);
    // The same event as typing, so whatever listens to the form hears it.
    el.dispatchEvent(new Event('input', { bubbles: true }));
    setNote(wanted > next ? tooMuch ?? `${inr(next / 100)} is the most.` : wanted < next ? `${inr(next / 100)} is the least.` : '');
  };
  return <div className="amt"><label className="fl"><span>{label}{optional && <> <span className="soft">Optional</span></>}</span><span className="rs"><span aria-hidden="true">₹</span><input ref={box} name={name} type="text" inputMode="decimal" autoComplete="off" required={!optional}
    pattern="\s*[0-9]{1,5}(\.[0-9]{1,2})?\s*" title="An amount in rupees" defaultValue={value ?? ''} onInvalid={e => e.currentTarget.closest('details')?.setAttribute('open', '')} onInput={e => { check(e.currentTarget); setNote(''); }} /></span></label>
    <div className="asteps" role="group" aria-label="Change the amount">{STEPS.map(by => <button key={by} type="button" onClick={() => move(by)} aria-label={`${inr(Math.abs(by))} ${by < 0 ? 'less' : 'more'}`}>{by < 0 ? '−' : '+'}{inr(Math.abs(by))}</button>)}</div>
    {children}<p className="soft small anote" role="status">{note}</p></div>;
}
