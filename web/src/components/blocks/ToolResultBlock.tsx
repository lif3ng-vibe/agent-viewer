/**
 * `toolResult` block: tool name + result text. Errors get a rose border and a
 * 「错误」 badge; results longer than LONG_TEXT_COLLAPSE_LINES start collapsed.
 */
import type { MessageBlock } from '../../lib/types';
import { blockBool, blockString, countLines, outputPlaceholder, shouldCollapseLongText } from '../../lib/blocks';
import { Collapse } from '../Collapse';
import { ErrorBadge } from '../Badges';

export function ToolResultBlock({ block }: { block: MessageBlock }) {
  const toolName = blockString(block, 'toolName') || '未知工具';
  const content = blockString(block, 'content');
  const isError = blockBool(block, 'isError');
  const long = shouldCollapseLongText(content);

  return (
    <div
      className={`rounded-lg border p-3 text-sm ${
        isError
          ? 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40'
          : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60'
      }`}
    >
      <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        <span>工具结果 · {toolName}</span>
        {isError && <ErrorBadge />}
        {long && <span className="text-slate-400 dark:text-slate-500">{countLines(content)} 行，已折叠</span>}
      </div>
      {long ? (
        <Collapse label="展开完整结果">
          <pre className="overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
            {content}
          </pre>
        </Collapse>
      ) : (
        <pre className="overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
          {outputPlaceholder(content)}
        </pre>
      )}
    </div>
  );
}
