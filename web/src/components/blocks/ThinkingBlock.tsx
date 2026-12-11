/**
 * `thinking` block: collapsed by default; redacted or empty thinking shows
 * 「思考内容已隐藏」 instead of an empty disclosure (FR-3).
 */
import type { MessageBlock } from '../../lib/types';
import { blockString, isRedactedThinking } from '../../lib/blocks';
import { Collapse } from '../Collapse';
import { MarkdownView } from '../MarkdownView';

export function ThinkingBlock({ block }: { block: MessageBlock }) {
  if (isRedactedThinking(block)) {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
        思考内容已隐藏
      </p>
    );
  }
  const text = blockString(block, 'text');
  return (
    <Collapse label="思考过程" meta="已折叠">
      <MarkdownView>{text}</MarkdownView>
    </Collapse>
  );
}
