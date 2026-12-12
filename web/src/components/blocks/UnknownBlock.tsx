/** Fallback for unknown block kinds — plain text placeholder, never a crash. */
import type { MessageBlock } from '../../lib/types';

export function UnknownBlock({ block }: { block: MessageBlock }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">
      未知内容块（{block.type}）
    </p>
  );
}
