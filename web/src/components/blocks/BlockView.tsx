/**
 * Content-block dispatch (FR-3 table). Unknown kinds land on UnknownBlock so a
 * foreign payload never crashes the detail view (AC-3.4).
 */
import type { MessageBlock } from '../../lib/types';
import { TextBlock } from './TextBlock';
import { ThinkingBlock } from './ThinkingBlock';
import { ToolCallBlock } from './ToolCallBlock';
import { ToolResultBlock } from './ToolResultBlock';
import { BashExecutionBlock } from './BashExecutionBlock';
import { UnknownBlock } from './UnknownBlock';

export function BlockView({ block }: { block: MessageBlock }) {
  switch (block.type) {
    case 'text':
      return <TextBlock block={block} />;
    case 'thinking':
      return <ThinkingBlock block={block} />;
    case 'toolCall':
      return <ToolCallBlock block={block} />;
    case 'toolResult':
      return <ToolResultBlock block={block} />;
    case 'bashExecution':
      return <BashExecutionBlock block={block} />;
    default:
      return <UnknownBlock block={block} />;
  }
}
