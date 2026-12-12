/**
 * The five UI states of FR-4 in one place, each with a distinct message and a
 * recovery path. Status/alert semantics: failures use role="alert" (assertive
 * announcement), the rest role="status" + aria-live="polite" (NFR-3).
 */
import type { ReactNode } from 'react';

export type StatusVariant =
  | 'loading'
  | 'empty-agents'
  | 'empty-filtered'
  | 'empty-session'
  | 'error'
  | 'parseError'
  | 'unreachable';

export interface StatusPanelProps {
  variant: StatusVariant;
  /** Override the default title (defaults per variant, zh-CN copy). */
  title?: string;
  /** Override the default description. */
  description?: string;
  /** Recovery action label + handler (重试 / 清除筛选 / …). */
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
}

const DEFAULTS: Record<StatusVariant, { title: string; description: string }> = {
  loading: { title: '加载中…', description: '正在从本地服务读取数据。' },
  'empty-agents': {
    title: '未检测到任何 Agent',
    description: 'AgentViewer 没有在默认路径下找到会话数据。请确认本机已安装并使用过以下任一工具：',
  },
  'empty-filtered': {
    title: '没有匹配的会话',
    description: '当前筛选条件下没有会话。可以清除筛选后重试。',
  },
  'empty-session': {
    title: '这是一个空会话',
    description: '该会话文件中没有可展示的消息（可能是空文件或仅有会话头）。',
  },
  error: { title: '接口错误', description: '' },
  parseError: { title: '响应格式异常', description: '服务返回的数据与接口契约不符。' },
  unreachable: {
    title: '服务不可达',
    description: '无法连接本地服务，它可能已经退出。请重新启动 AgentViewer。',
  },
};

const FAILURE_VARIANTS: ReadonlySet<StatusVariant> = new Set(['error', 'parseError', 'unreachable']);

export function StatusPanel({ variant, title, description, actionLabel, onAction, children }: StatusPanelProps) {
  const defaults = DEFAULTS[variant];
  const isFailure = FAILURE_VARIANTS.has(variant);
  const finalTitle = title ?? defaults.title;
  const finalDescription = description ?? defaults.description;

  return (
    <div
      role={isFailure ? 'alert' : 'status'}
      aria-live={isFailure ? 'assertive' : 'polite'}
      data-variant={variant}
      className={`mx-auto my-8 max-w-xl rounded-xl border p-6 text-center ${
        isFailure
          ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
      }`}
    >
      {variant === 'loading' ? (
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-sky-600 motion-reduce:animate-none motion-reduce:border-t-slate-400"
        />
      ) : (
        <div aria-hidden="true" className="mb-2 text-2xl">
          {isFailure ? '⚠️' : variant.startsWith('empty') ? '🗂️' : '⏳'}
        </div>
      )}
      <h2 className="text-base font-semibold">{finalTitle}</h2>
      {finalDescription.length > 0 && <p className="mt-1 text-sm">{finalDescription}</p>}
      {children}
      {actionLabel !== undefined && onAction !== undefined && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
