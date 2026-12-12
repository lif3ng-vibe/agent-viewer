/** `text` block: safe Markdown (GFM), monospace code blocks with inner scroll. */
import type { MessageBlock } from '../../lib/types';
import { blockString } from '../../lib/blocks';
import { MarkdownView } from '../MarkdownView';

export function TextBlock({ block }: { block: MessageBlock }) {
  const text = blockString(block, 'text');
  if (text.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">（空文本块）</p>;
  }
  return <MarkdownView>{text}</MarkdownView>;
}
