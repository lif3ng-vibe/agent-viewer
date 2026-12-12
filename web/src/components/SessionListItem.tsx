/**
 * One session row (AC-2.2 / AC-F2.5): primary line is displayName ?? summary,
 * meta line carries agent, workingDir (+推测), time and message count (+估算).
 * The whole row is a button — keyboard focus + Enter/Space opens the detail.
 */
import { formatDateTime, formatRelativeTime, formatMessageCount } from '../lib/format';
import type { SessionSummary } from '../lib/types';
import { Badge, EstimatedBadge, GuessedBadge } from './Badges';

export interface SessionListItemProps {
  session: SessionSummary;
  showAgent: boolean;
  onOpen: (sessionId: string) => void;
}

export function SessionListItem({ session, showAgent, onOpen }: SessionListItemProps) {
  const title = session.displayName ?? session.summary;
  const primary = title.length > 0 ? title : '（空会话）';
  const modified = formatDateTime(session.lastModified);
  const relative = formatRelativeTime(session.lastModified);

  return (
    <li>
      <button
        type="button"
        data-session-id={session.id}
        onClick={() => onOpen(session.id)}
        title={title.length > 0 ? title : '空会话'}
        className="w-full rounded-lg border border-transparent px-3 py-2.5 text-left focus-visible:border-sky-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 hover:bg-slate-50 dark:hover:bg-slate-800/60"
      >
        <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{primary}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {showAgent && <Badge tone="accent">{session.agentName}</Badge>}
          <span className="min-w-0 max-w-full truncate" title={session.workingDir}>
            {session.workingDir.length > 0 ? session.workingDir : '（未知目录）'}
          </span>
          {session.workingDirEstimated === true && <GuessedBadge />}
          {modified.length > 0 && (
            <time dateTime={session.lastModified} title={`${session.lastModified}${relative ? `（${relative}）` : ''}`}>
              {modified}
            </time>
          )}
          <span>
            {formatMessageCount(session.messageCount)}
            {session.messageCountEstimated && <EstimatedBadge />}
          </span>
        </span>
      </button>
    </li>
  );
}
