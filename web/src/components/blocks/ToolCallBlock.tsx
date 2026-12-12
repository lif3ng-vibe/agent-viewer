/**
 * `toolCall` block: tool name + pretty-printed JSON arguments, collapsed by
 * default. Non-serializable arguments degrade to String() (lib/blocks.ts).
 */
import type { MessageBlock } from '../../lib/types';
import { blockString, formatToolArguments } from '../../lib/blocks';
import { Collapse } from '../Collapse';

export function ToolCallBlock({ block }: { block: MessageBlock }) {
  const name = blockString(block, 'name') || '未知工具';
  const hasArguments = block.arguments !== undefined;
  const argsText = hasArguments ? formatToolArguments(block.arguments) : '';
  return (
    <Collapse label={`工具调用 · ${name}`} meta={argsText.length > 0 ? `${argsText.split('\n').length} 行参数` : undefined}>
      <pre className="overflow-x-auto rounded bg-slate-100 p-2 font-mono text-xs leading-5 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
        {argsText.length > 0 ? argsText : '（无参数）'}
      </pre>
    </Collapse>
  );
}
