"use client";

import { memo, useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";

function CodeBlockWithCopy({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#F7F5F2]">
      <div className="flex items-center justify-between border-b border-[#EAE6E0] bg-[#F2EFEA] px-3 py-1">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#5C5752]">
          {lang || "kode"}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Salin kode"
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#5C5752] hover:bg-white hover:text-[#141414]"
        >
          {copied ? <Check className="h-3 w-3 text-[#2E7D32]" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? "Tersalin" : "Salin"}</span>
        </button>
      </div>
      <pre className="ai-dark-scroll overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-[#141414]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const INLINE_RE = /(\[[^\]]+\]\((?:https?:\/\/|\/)[^\s)]+\)|\*\*[\s\S]+?\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;

const WORD_ANIM_TAIL_RE = /(\S+\s*)$/;

function renderStreamingInlineText(str: string, keyBase: string): ReactNode {
  const m = WORD_ANIM_TAIL_RE.exec(str);
  if (!m) return str;
  const start = m.index;
  if (start === 0) {
    return (
      <span key={`${keyBase}-w`} className="ai-stream-word">
        {str}
      </span>
    );
  }
  return (
    <>
      {str.slice(0, start)}
      <span key={`${keyBase}-w`} className="ai-stream-word">
        {str.slice(start)}
      </span>
    </>
  );
}

function renderInline(text: string, depth = 0, animateTail = false): ReactNode[] {
  if (depth > 3) return [text];
  const tokens: ReactNode[] = [];
  const re = new RegExp(INLINE_RE.source, "g");
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      tokens.push(text.slice(last, m.index));
    }
    const raw = m[0];
    const isAtEnd = animateTail && m.index + raw.length >= text.length;
    if (raw.startsWith("[") && raw.includes("](") && raw.endsWith(")")) {
      const lm = /^\[([^\]]+)\]\(((?:https?:\/\/|\/)[^\s)]+)\)$/.exec(raw);
      if (lm) {
        const href = lm[2].startsWith("//") ? "" : lm[2];
        const isInternal = href.startsWith("/");
        if (href) {
          tokens.push(
            <a
              key={`a${idx++}`}
              href={href}
              {...(isInternal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
              className="font-medium text-[#8E1E24] underline decoration-[#BE2930]/45 underline-offset-2 transition-colors hover:text-[#BE2930] hover:decoration-[#BE2930]"
            >
              {isAtEnd ? renderStreamingInlineText(lm[1], `a${idx}`) : lm[1]}
            </a>,
          );
        } else {
          tokens.push(raw);
        }
      } else {
        tokens.push(raw);
      }
    } else if (raw.startsWith("**") && raw.endsWith("**") && raw.length > 4) {
      tokens.push(
        <strong key={`b${idx++}`} className="font-semibold text-[#141414]">
          {renderInline(raw.slice(2, -2), depth + 1, isAtEnd)}
        </strong>,
      );
    } else if (raw.startsWith("`") && raw.endsWith("`") && raw.length > 2) {
      tokens.push(
        <code
          key={`c${idx++}`}
          className="rounded-md border border-[#EAE6E0] bg-[#F7F5F2] px-1.5 py-0.5 font-mono text-[11.5px] normal-case text-[#8E1E24]"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("*") && raw.endsWith("*") && raw.length > 2) {
      tokens.push(
        <em key={`i${idx++}`} className="italic text-[#5C5752]">
          {renderInline(raw.slice(1, -1), depth + 1, isAtEnd)}
        </em>,
      );
    } else {
      tokens.push(raw);
    }
    last = m.index + raw.length;
  }
  if (last < text.length) {
    const rest = text.slice(last);
    tokens.push(animateTail ? renderStreamingInlineText(rest, `t${idx}`) : rest);
  }
  return tokens;
}

function isTableDivider(line: string): boolean {
  return /^\|?\s*(?::?-{2,}:?|:-+:?|:-|-:)\s*(\|\s*(?::?-{2,}:?|:-+:?|:-|-:)\s*)+\|?$/.test(
    line.trim(),
  );
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/**
 * Splits normalized markdown into immutable completed prefix chunks and the active tail chunk
 * (adapted from OpenCode V2 stream_prefix pattern). During streaming, only the tail re-parses.
 */
function splitCompletedMarkdownPrefix(content: string): { prefix: string; tail: string } {
  const normalized = content.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  let inFence = false;
  let lastSafeEndLine = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      if (!inFence && i + 1 < lines.length && lines[i + 1].trim() === "") {
        lastSafeEndLine = i + 1;
      }
      continue;
    }
    if (!inFence && trimmed === "" && i < lines.length - 1) {
      // Wait for at least one non-empty line after blank boundary before freezing prefix
      // so tables/lists don't split across blank edge mid-chunk.
      lastSafeEndLine = i;
    }
  }

  if (lastSafeEndLine < 0) return { prefix: "", tail: normalized };
  const prefix = lines.slice(0, lastSafeEndLine + 1).join("\n");
  const tail = lines.slice(lastSafeEndLine + 1).join("\n");
  return { prefix, tail };
}

function parseMarkdownBlocks(text: string, keyPrefix: string, animateTail = false): ReactNode[] {
  if (!text) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`${keyPrefix}-hr${key++}`} className="my-2 border-[#EAE6E0]" />);
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <CodeBlockWithCopy
          key={`${keyPrefix}-pre${key++}`}
          lang={lang}
          code={codeLines.join("\n")}
        />,
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`${keyPrefix}-tbl${key++}`}
          className="ai-dark-scroll overflow-x-auto rounded-xl border border-[#EAE6E0] bg-white shadow-[0_1px_2px_rgba(20,20,20,0.03)]"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#EAE6E0] bg-[#F7F5F2]">
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="whitespace-nowrap px-3 py-2 text-[11px] font-semibold tracking-wide text-[#8E1E24]"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-[#EAE6E0] last:border-b-0">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 align-top text-[#141414]">
                      {renderInline(r[ci] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Heading (# / ## / ###)
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      const lvl = hMatch[1].length;
      blocks.push(
        <h3
          key={`${keyPrefix}-h${key++}`}
          className={`flex items-center gap-2 font-semibold tracking-tight text-[#141414] ${
            lvl === 1
              ? "pt-2 text-[16px]"
              : lvl === 2
                ? "pt-1.5 text-[15px]"
                : "border-l-2 border-[#BE2930]/75 pl-2.5 pt-0.5 text-[14px]"
          }`}
        >
          <span>{renderInline(hMatch[2])}</span>
        </h3>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed === ">" || trimmed.startsWith("> ")) {
      const qLines: string[] = [];
      while (i < lines.length && (lines[i].trim() === ">" || lines[i].trim().startsWith("> "))) {
        const rawLine = lines[i].trim();
        qLines.push(rawLine === ">" ? "" : rawLine.slice(2));
        i += 1;
      }
      const paragraphs: string[] = [];
      let buf: string[] = [];
      for (const ql of qLines) {
        if (!ql.trim()) {
          if (buf.length > 0) {
            paragraphs.push(buf.join(" "));
            buf = [];
          }
        } else {
          buf.push(ql);
        }
      }
      if (buf.length > 0) paragraphs.push(buf.join(" "));
      blocks.push(
        <blockquote
          key={`${keyPrefix}-q${key++}`}
          className="space-y-2 rounded-r-xl border-l-2 border-[#BE2930]/65 bg-[#F7F5F2] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#5C5752]"
        >
          {paragraphs.map((p, pi) => (
            <p key={pi}>{renderInline(p)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list (- / * / •)
    if (/^(?:[-*•])\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-*•])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-*•])\s+/, ""));
        i += 1;
      }
      const isSlideList = items.every((it) => /^\*\*?Slide\s+\d+/i.test(it));
      const isKvList =
        !isSlideList &&
        items.length >= 2 &&
        items.every((it) => {
          const m = /^\*\*([^*]+?)(:)?\*\*(:)?\s+/.exec(it);
          return Boolean(m && (m[2] || m[3]) && !m[1].includes("]("));
        });

      if (isSlideList) {
        blocks.push(
          <div
            key={`${keyPrefix}-slides${key++}`}
            className="space-y-1.5 rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] p-2.5"
          >
            {items.map((it, idx) => {
              const splitMatch = /^\*\*([^*]+?)(?::)?\*\*(?::)?\s*(.*)$/.exec(it);
              if (splitMatch) {
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-0.5 rounded-lg border border-[#EAE6E0] bg-white px-3 py-2 sm:flex-row sm:items-baseline sm:gap-3"
                  >
                    <span className="shrink-0 text-[11px] font-semibold tracking-wide text-[#8E1E24]">
                      {splitMatch[1].replace(/:$/, "")}
                    </span>
                    <span className="min-w-0 text-[13px] leading-relaxed text-[#141414]">
                      {renderInline(splitMatch[2])}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[#EAE6E0] bg-white px-3 py-2 text-[13px] leading-relaxed text-[#141414]"
                >
                  {renderInline(it)}
                </div>
              );
            })}
          </div>,
        );
      } else if (isKvList) {
        blocks.push(
          <ul
            key={`${keyPrefix}-kv${key++}`}
            className="divide-y divide-[#EAE6E0] overflow-hidden rounded-xl border border-[#EAE6E0] bg-[#FCFBF9]"
          >
            {items.map((it, idx) => {
              const kv = /^\*\*([^*]+?)(?::)?\*\*(?::)?\s*(.*)$/.exec(it);
              if (!kv) {
                return (
                  <li key={idx} className="px-3.5 py-2.5 text-[13px] leading-relaxed text-[#141414]">
                    {renderInline(it)}
                  </li>
                );
              }
              return (
                <li
                  key={idx}
                  className="flex flex-col gap-0.5 px-3.5 py-2.5 text-[13px] leading-relaxed sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <span className="shrink-0 text-[11.5px] font-semibold text-[#8E1E24] sm:min-w-[128px]">
                    {kv[1].replace(/:$/, "")}
                  </span>
                  <span className="min-w-0 flex-1 text-[#141414]">
                    {renderInline(kv[2])}
                  </span>
                </li>
              );
            })}
          </ul>,
        );
      } else {
        blocks.push(
          <ul key={`${keyPrefix}-ul${key++}`} className="space-y-1.5 pl-0.5">
            {items.map((it, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-[14px] leading-[1.68] text-[#1E1C1A]"
              >
                <span
                  aria-hidden="true"
                  className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#BE2930]"
                />
                <span className="min-w-0 flex-1">{renderInline(it)}</span>
              </li>
            ))}
          </ul>,
        );
      }
      continue;
    }

    // Ordered list (1. / 2.)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string }> = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const m = /^(\d+)\.\s+(.*)$/.exec(lines[i].trim());
        if (m) items.push({ num: m[1], text: m[2] });
        i += 1;
      }
      blocks.push(
        <ol key={`${keyPrefix}-ol${key++}`} className="space-y-2 pl-0.5">
          {items.map((it, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-[14px] leading-[1.68] text-[#1E1C1A]"
            >
              <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-[#EAE6E0] bg-[#F7F5F2] px-1 font-mono text-[10.5px] font-semibold tabular-nums text-[#8E1E24]">
                {it.num}
              </span>
              <span className="min-w-0 flex-1">{renderInline(it.text)}</span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph
    const pLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith("```") ||
        next === ">" ||
        next.startsWith("> ") ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^(#{1,3})\s+/.test(next) ||
        /^(?:[-*•])\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        (next.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(next);
      i += 1;
    }
    blocks.push(
      <p key={`${keyPrefix}-p${key++}`} className="text-[14px] leading-[1.72] text-[#1E1C1A]">
        {renderInline(pLines.join(" "), 0, animateTail && i >= lines.length)}
      </p>,
    );
  }

  return blocks;
}

const FrozenMarkdownPrefix = memo(function FrozenMarkdownPrefix({
  prefix,
}: {
  prefix: string;
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(prefix, "pfx"), [prefix]);
  if (blocks.length === 0) return null;
  return <>{blocks}</>;
});

export const AiMessageMarkdown = memo(function AiMessageMarkdown({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  const { prefix, tail } = useMemo(() => {
    if (!streaming) return { prefix: "", tail: content };
    return splitCompletedMarkdownPrefix(content);
  }, [content, streaming]);

  const tailBlocks = useMemo(
    () => parseMarkdownBlocks(tail, "tail", streaming),
    [tail, streaming],
  );

  return (
    <div className="space-y-3 break-words">
      {prefix ? <FrozenMarkdownPrefix prefix={prefix} /> : null}
      {tailBlocks}
      {streaming ? (
        <span
          aria-hidden="true"
          className="ai-stream-caret ml-0.5 inline-block h-[14px] w-[2px] align-middle rounded-full bg-[#BE2930]"
        />
      ) : null}
    </div>
  );
});
