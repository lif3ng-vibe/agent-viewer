/**
 * Safe Markdown rendering (FR-5 / design D5).
 *
 *  - react-markdown without rehype-raw never parses raw HTML: payloads such as
 *    `<script>` are shown as escaped plain text (verified in xss.test.tsx).
 *  - `a` is replaced by an inert code-styled span, `img` by its alt text: a
 *    session can therefore not create a link out of the page, a navigation, or
 *    an outgoing request (NFR-5).
 *  - `javascript:` URLs would be stripped by react-markdown's default URL
 *    transform anyway; the overrides above remove the channel entirely.
 */
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const components: Components = {
  a: ({ children, href, title }) => (
    <code
      className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em] break-all dark:bg-slate-800"
      title={typeof title === 'string' ? title : typeof href === 'string' ? `链接已禁用：${href}` : undefined}
    >
      {children}
    </code>
  ),
  img: ({ alt }) => (
    <span className="text-slate-500 dark:text-slate-400">
      {typeof alt === 'string' && alt.length > 0 ? alt : '（图片不加载）'}
    </span>
  ),
};

/** `children` is the raw markdown string (react-markdown only accepts text). */
export function MarkdownView({ children }: { children: string }) {
  return (
    <div className="markdown-body">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </Markdown>
    </div>
  );
}
