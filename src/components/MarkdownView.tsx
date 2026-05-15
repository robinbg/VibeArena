import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Renders a Markdown string with the dark, monospace-friendly styling used
 * throughout the contest detail / IDE pages. Supports GitHub-flavored
 * markdown — fenced code blocks, tables, task lists, autolinks.
 *
 * Rationale: backend-seeded problem descriptions are real markdown, with
 * tables (scoring rubrics) and fenced code (sample I/O). Wrapping them in a
 * single `<p whitespace-pre-line>` displays the raw `##`, `|`, and `\r\n`
 * characters and looks broken. This component renders them properly.
 */
interface Props {
  /** Markdown source. Empty / undefined renders nothing. */
  source: string | null | undefined;
  /** Extra classes appended to the wrapper. */
  className?: string;
}

const MarkdownView: React.FC<Props> = ({ source, className = '' }) => {
  if (!source) return null;

  return (
    <div
      className={`prose prose-invert max-w-none text-gray-300 ${className}`.trim()}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-bold text-white mt-2 mb-4">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl font-semibold text-white mt-6 mb-3">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-lg font-semibold text-white mt-5 mb-2">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-base font-semibold text-white mt-4 mb-2">{children}</h4>
          ),
          p: ({ children }) => (
            <p className="text-gray-300 leading-relaxed my-3">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc list-outside pl-6 my-3 space-y-1 text-gray-300">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal list-outside pl-6 my-3 space-y-1 text-gray-300">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-purple-400 hover:text-purple-300 underline underline-offset-2"
            >
              {children}
            </a>
          ),
          strong: ({ children }) => (
            <strong className="text-white font-semibold">{children}</strong>
          ),
          em: ({ children }) => <em className="text-gray-200">{children}</em>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-purple-500/60 bg-purple-500/5 px-4 py-2 my-4 text-gray-300 italic">
              {children}
            </blockquote>
          ),
          code: ({ inline, children, className: cn }: any) => {
            if (inline) {
              return (
                <code className="px-1.5 py-0.5 rounded bg-gray-800 text-purple-200 text-[0.92em] font-mono">
                  {children}
                </code>
              );
            }
            return (
              <code className={`${cn ?? ''} font-mono text-sm`}>{children}</code>
            );
          },
          pre: ({ children }) => (
            <pre className="bg-gray-900 border border-gray-700 rounded-lg p-4 my-4 overflow-x-auto text-sm text-gray-200">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-4">
              <table className="min-w-full text-sm border border-gray-700 rounded-lg overflow-hidden">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-gray-800 text-white">{children}</thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-gray-800">{children}</tbody>
          ),
          tr: ({ children }) => <tr>{children}</tr>,
          th: ({ children }) => (
            <th className="px-3 py-2 text-left font-semibold border-b border-gray-700">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 align-top text-gray-300">{children}</td>
          ),
          hr: () => <hr className="my-6 border-gray-700" />,
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
};

export default MarkdownView;
