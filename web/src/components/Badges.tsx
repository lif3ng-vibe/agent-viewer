/**
 * Small badges. Every state is carried by text *and* color so meaning never
 * depends on color alone (NFR-3).
 */
import type { ReactNode } from 'react';

type Tone = 'neutral' | 'accent' | 'warn' | 'error';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  accent: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300',
  warn: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
  error: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
};

export function Badge({ tone = 'neutral', title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

/** 「估算」 — message count derived from file size (F2). */
export function EstimatedBadge() {
  return (
    <Badge tone="warn" title="会话文件过大，消息数按文件大小估算">
      估算
    </Badge>
  );
}

/** 「推测」 — working directory decoded from the directory name (D7). */
export function GuessedBadge() {
  return (
    <Badge tone="warn" title="未能从会话内容读取工作目录，此路径由目录名推测">
      推测
    </Badge>
  );
}

/** 「错误」 — failed tool call / non-zero bash exit. */
export function ErrorBadge() {
  return <Badge tone="error">错误</Badge>;
}
