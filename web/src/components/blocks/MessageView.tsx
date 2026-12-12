/**
 * One message row (FR-3 role rendering). Memoized by message object identity:
 * appending a page re-renders only the new messages, keeping scroll and DOM
 * stable (NFR-4 / AC-F3.6).
 */
import { memo } from 'react';

import type { SessionMessage } from '../../lib/types';
import { formatDateTime } from '../../lib/format';
import { roleLabel } from '../../lib/blocks';
import { BlockView } from './BlockView';

const ROLE_STYLES: Record<string, string> = {
  user: 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60',
  assistant: 'border-sky-200 bg-sky-50/60 dark:border-sky-900 dark:bg-sky-950/30',
  toolResult: 'border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20',
};

export const MessageView = memo(function MessageView({ message }: { message: SessionMessage }) {
  const time = formatDateTime(message.timestamp);
  return (
    <article
      data-role={message.role}
      className={`rounded-xl border p-3 ${ROLE_STYLES[message.role] ?? ROLE_STYLES.user}`}
    >
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 font-medium ${
            message.role === 'assistant'
              ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300'
              : message.role === 'toolResult'
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {roleLabel(message.role)}
        </span>
        {time.length > 0 && <time dateTime={message.timestamp}>{time}</time>}
      </div>
      <div className="space-y-2">
        {message.blocks.map((block, index) => (
          <BlockView key={index} block={block} />
        ))}
      </div>
    </article>
  );
});
