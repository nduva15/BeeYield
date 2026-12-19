import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface MarkdownRendererProps {
  content: string;
}

/**
 * Normalize legacy WhatsApp `*bold*` and `• ` bullets into standard GFM Markdown
 * without altering fenced/inline code blocks or existing `**bold**` syntax.
 */
function normalizeWhatsAppMarkdown(raw: string): string {
  if (!raw) return "";
  const hasWhatsAppStyle = /(?:^|\n)\s*•\s+|\*(?!\s)[^*\n]+(?<!\s)\*/.test(raw);
  if (!hasWhatsAppStyle) return raw;

  return raw
    .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment; // preserve code blocks & inline code verbatim
      return segment
        .replace(/^(\s*)•\s+/gm, "$1- ")
        .replace(/(?<!\*)\*(?!\s|\*)([^*\n]+?)(?<!\s|\*)\*(?!\*)/g, "**$1**");
    })
    .join("");
}

export default function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const normalized = normalizeWhatsAppMarkdown(content);
  return (
    <div className="ceba-markdown text-[13.5px] sm:text-sm leading-relaxed text-foreground/95 space-y-2.5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg sm:text-xl font-extrabold font-display tracking-tight text-foreground mt-5 mb-2.5 pb-1.5 border-b border-border/60 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base sm:text-lg font-bold font-display tracking-tight text-foreground mt-4 mb-2 pb-1 border-b border-border/40 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm sm:text-[15px] font-bold text-foreground mt-3.5 mb-1.5 first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-muted-foreground mt-3 mb-1 first:mt-0">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="mb-2.5 last:mb-0 leading-relaxed text-foreground/90">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 mb-3 space-y-1.5 marker:text-amber-500">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 mb-3 space-y-1.5 marker:text-amber-600 dark:marker:text-amber-400 marker:font-semibold">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed pl-0.5 text-foreground/90">{children}</li>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-foreground/80">{children}</em>
          ),
          code: ({ children, className }) => {
            const isBlock = className?.includes("language-");
            if (isBlock) {
              return (
                <code className="block bg-muted/80 border border-border rounded-xl p-3.5 my-3 text-xs font-mono overflow-x-auto leading-relaxed">
                  {children}
                </code>
              );
            }
            return (
              <code className="bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20 rounded-md px-1.5 py-0.5 text-[12px] font-mono">
                {children}
              </code>
            );
          },
          pre: ({ children }) => <pre className="my-2 overflow-x-auto">{children}</pre>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-xl border-l-4 border-amber-500 bg-amber-500/10 dark:bg-amber-500/10 px-4 py-2.5 text-foreground/90 [&>p]:mb-0">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-600 dark:text-amber-400 font-medium underline underline-offset-2 hover:opacity-80 transition-opacity"
            >
              {children}
            </a>
          ),
          img: ({ src, alt }) => (
            <figure className="my-5 rounded-2xl overflow-hidden border border-border/60 bg-card shadow-sm">
              <img src={src} alt={alt || ""} className="w-full h-auto max-h-[520px] object-cover" />
              {alt && (
                <figcaption className="p-3 text-xs text-muted-foreground bg-muted/30 italic text-center border-t border-border/40">
                  {alt}
                </figcaption>
              )}
            </figure>
          ),
          hr: () => <hr className="my-4 border-border/60" />,
          table: ({ children }) => (
            <div className="my-4 w-full overflow-x-auto rounded-xl border border-border/80 bg-card/70 shadow-sm">
              <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-amber-500/10 dark:bg-amber-500/15 border-b border-border/80">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border/50">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="even:bg-muted/25 hover:bg-amber-500/5 transition-colors">
              {children}
            </tr>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-foreground whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 text-foreground/90 align-top leading-relaxed">
              {children}
            </td>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
