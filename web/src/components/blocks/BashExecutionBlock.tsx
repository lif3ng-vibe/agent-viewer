/**
 * `bashExecution` block (PI): `$ command` line + output + exit code badge.
 */
import type { MessageBlock } from '../../lib/types';
import { blockBool, blockNumber, blockString, formatExitCode, outputPlaceholder } from '../../lib/blocks';
import { Badge, ErrorBadge } from '../Badges';

export function BashExecutionBlock({ block }: { block: MessageBlock }) {
  const command = blockString(block, 'command');
  const output = blockString(block, 'output');
  const exitCode = blockNumber(block, 'exitCode');
  const isError = blockBool(block, 'isError');

  return (
    <div
      className={`rounded-lg border p-3 text-sm ${
        isError
          ? 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/40'
          : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60'
      }`}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">命令执行</span>
        {isError && <ErrorBadge />}
        <Badge tone={isError ? 'error' : 'neutral'}>{formatExitCode(exitCode, isError)}</Badge>
      </div>
      {command.length > 0 && (
        <pre className="overflow-x-auto rounded bg-slate-100 px-2 py-1.5 font-mono text-xs leading-5 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
          {'$ '}
          {command}
        </pre>
      )}
      <pre className="mt-1.5 overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
        {outputPlaceholder(output)}
      </pre>
    </div>
  );
}
