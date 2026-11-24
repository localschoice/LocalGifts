'use client';

/**
 * Shared shadcn date / time pickers (replace the native OS inputs): a row that opens a Calendar popover, and a row that
 * opens an hour/minute list. Values stay `YYYY-MM-DD` / `HH:mm`. Used by Give (occasion step) and Checkout (Personalise).
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { nl, enGB } from 'date-fns/locale';
import { ChevronRight } from 'lucide-react';
import { Calendar as CalendarPicker } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const ROW = 'flex h-14 w-full items-center gap-3 rounded-xl border border-border bg-background px-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-expanded:bg-muted/40';
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

function RowFace({ icon: Icon, display, placeholder }) {
  return (
    <>
      <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
      <span className={`flex-1 text-[15px] ${display ? 'font-medium text-navy' : 'text-muted-foreground'}`}>{display || placeholder}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </>
  );
}

function toDate(value) {
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function DatePickerRow({ id, icon, value, onChange, display, placeholder, label, locale, minDate, maxDate, className = '' }) {
  const [open, setOpen] = useState(false);
  const selected = value ? toDate(value) : undefined;
  const disabledDays = [minDate && { before: toDate(minDate) }, maxDate && { after: toDate(maxDate) }].filter(Boolean);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={id} aria-label={label} className={`${ROW} ${className}`}>
        <RowFace icon={icon} display={display} placeholder={placeholder} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <CalendarPicker
          mode="single"
          selected={selected}
          defaultMonth={selected}
          locale={locale === 'nl' ? nl : enGB}
          weekStartsOn={1}
          disabled={disabledDays.length ? disabledDays : undefined}
          onSelect={(d) => {
            if (!d) return;
            onChange(format(d, 'yyyy-MM-dd'));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export function TimePickerRow({ id, icon, value, onChange, placeholder, label, clearLabel, className = '' }) {
  const [open, setOpen] = useState(false);
  const [h = '', m = ''] = value ? value.split(':') : [];
  function pick(nextH, nextM) {
    onChange(`${nextH || '12'}:${nextM || '00'}`);
  }
  const cell = (active) => `flex h-9 w-full items-center justify-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={id} aria-label={label} className={`${ROW} ${className}`}>
        <RowFace icon={icon} display={value} placeholder={placeholder} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <div className="grid grid-cols-2 gap-2">
          <div role="listbox" aria-label={label} className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {HOURS.map((x) => (
              <button key={x} type="button" role="option" aria-selected={x === h} className={cell(x === h)} onClick={() => pick(x, m)}>{x}</button>
            ))}
          </div>
          <div role="listbox" aria-label={label} className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {MINUTES.map((x) => (
              <button key={x} type="button" role="option" aria-selected={x === m} className={cell(x === m)} onClick={() => pick(h, x)}>{x}</button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          {value && (
            <button type="button" onClick={() => { onChange(''); setOpen(false); }} className="h-9 flex-1 rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted">{clearLabel}</button>
          )}
          <button type="button" onClick={() => setOpen(false)} disabled={!value} className="h-9 flex-1 rounded-lg bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-40">OK</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

