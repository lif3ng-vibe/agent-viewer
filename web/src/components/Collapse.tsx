/**
 * Shared disclosure control: <button> + aria-expanded + visible focus ring
 * (NFR-3 explicitly names this combination, design D12).
 */
import { useState, type ReactNode } from 'react';

export interface CollapseProps {
  /** Toggle label; always visible. */
  label: ReactNode;
  /** Secondary inline hint next to the label (e.g. line count). */
  meta?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}

export function Collapse({ label, meta, children, defaultOpen = false, className = '' }: CollapseProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={`rounded-lg border border-slate-200 dark:border-slate-700 ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <span aria-hidden="true" className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}>
          ▶
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {meta !== undefined && <span className="shrink-0 text-xs font-normal text-slate-500 dark:text-slate-400">{meta}</span>}
      </button>
      {open && <div className="border-t border-slate-200 p-3 dark:border-slate-700">{children}</div>}
    </div>
  );
}
