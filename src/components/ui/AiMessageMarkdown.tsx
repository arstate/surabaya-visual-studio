"use client";

import type { ReactNode } from "react";

function renderInline(text: string, depth = 0): ReactNode[] {
  if (depth > 3) return [text];
  const tokens: ReactNode[] = [];
  const re = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[\s\S]+?\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      tokens.push(text.slice(last, m.index));
    }
    const raw = m[0];
    if (raw.startsWith("[") && raw.includes("](") && raw.endsWith(")")) {
      const lm = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(raw);
      if (lm) {
        tokens.push(
          <a
            key={`a${idx++}`}
            href={lm[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#F6BA42] underline decoration-[#F6BA42]/45 underline-offset-2 transition-colors hover:text-[#F8CC72] hover:decoration-[#F6BA42]"
          >
            {lm[1]}
          </a>,
        );
      } else {
        tokens.push(raw);
      }
    } else if (raw.startsWith("**") && raw.endsWith("**") && raw.length > 4) {
      tokens.push(
        <strong key={`b${idx++}`} className="font-semibold text-[#FAF7F2]">
          {renderInline(raw.slice(2, -2), depth + 1)}
        </strong>,
      );
    } else if (raw.startsWith("`") && raw.endsWith("`") && raw.length > 2) {
      tokens.push(
        <code
          key={`c${idx++}`}
          className="rounded-md border border-[#34302A] bg-[#24221E] px-1.5 py-0.5 font-mono text-[11.5px] normal-case text-[#F6BA42]"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("*") && raw.endsWith("*") && raw.length > 2) {
      tokens.push(
        <em key={`i${idx++}`} className="italic text-[#DDD7CC]">
          {renderInline(raw.slice(1, -1), depth + 1)}
        </em>,
      );
    } else {
      tokens.push(raw);
    }
    last = m.index + raw.length;
  }
  if (last < text.length) {
    tokens.push(text.slice(last));
  }
  return tokens;
}

function isTableDivider(line: string): boolean {
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line.trim());
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function AiMessageMarkdown({
  content,
  streaming = false,
}: {
  content: string;
  streaming?: boolean;
}) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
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
      blocks.push(<hr key={`hr${key++}`} className="my-2 border-[#2D2A25]" />);
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <pre
          key={`pre${key++}`}
          className="ai-dark-scroll overflow-x-auto rounded-xl border border-[#2F2C27] bg-[#141312] p-3 font-mono text-[12px] leading-relaxed text-[#E5E0D7]"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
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
          key={`tbl${key++}`}
          className="ai-dark-scroll overflow-x-auto rounded-xl border border-[#2D2A26] bg-[#161513]"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#2D2A26] bg-[#1D1B18]">
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="whitespace-nowrap px-3 py-2 text-[11px] font-semibold tracking-wide text-[#F6BA42]"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-[#25231F] last:border-b-0">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-2 align-top text-[#E7E2D9]">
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
          key={`h${key++}`}
          className={`flex items-center gap-2 font-semibold tracking-tight text-[#F6F3ED] ${
            lvl === 1
              ? "pt-1.5 text-[15.5px]"
              : lvl === 2
                ? "pt-1 text-[14.5px]"
                : "border-l-2 border-[#F6BA42]/70 pl-2.5 pt-0.5 text-[13.5px]"
          }`}
        >
          <span>{renderInline(hMatch[2])}</span>
        </h3>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        qLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q${key++}`}
          className="rounded-r-xl border-l-2 border-[#F6BA42]/65 bg-[#23211E]/75 px-3.5 py-2.5 text-[13px] leading-relaxed text-[#DDD7CC]"
        >
          {renderInline(qLines.join(" "))}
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
        items.every((it) => /^\*\*[^*]+?(?::)?\*\*(?::)?\s+/.test(it));

      if (isSlideList) {
        blocks.push(
          <div
            key={`slides${key++}`}
            className="space-y-1.5 rounded-xl border border-[#2D2A26] bg-[#161513]/90 p-2.5"
          >
            {items.map((it, idx) => {
              const splitMatch = /^\*\*([^*]+?)(?::)?\*\*(?::)?\s*(.*)$/.exec(it);
              if (splitMatch) {
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-0.5 rounded-lg border border-[#25231F] bg-[#1C1B18] px-3 py-2 sm:flex-row sm:items-baseline sm:gap-3"
                  >
                    <span className="shrink-0 text-[11px] font-semibold tracking-wide text-[#F6BA42]">
                      {splitMatch[1].replace(/:$/, "")}
                    </span>
                    <span className="min-w-0 text-[13px] leading-relaxed text-[#EAE5DC]">
                      {renderInline(splitMatch[2])}
                    </span>
                  </div>
                );
              }
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[#25231F] bg-[#1C1B18] px-3 py-2 text-[13px] leading-relaxed text-[#EAE5DC]"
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
            key={`kv${key++}`}
            className="divide-y divide-[#25231F] overflow-hidden rounded-xl border border-[#2D2A26] bg-[#161513]/85"
          >
            {items.map((it, idx) => {
              const kv = /^\*\*([^*]+?)(?::)?\*\*(?::)?\s*(.*)$/.exec(it);
              if (!kv) {
                return (
                  <li key={idx} className="px-3.5 py-2.5 text-[13px] leading-relaxed text-[#EAE5DC]">
                    {renderInline(it)}
                  </li>
                );
              }
              return (
                <li
                  key={idx}
                  className="flex flex-col gap-0.5 px-3.5 py-2.5 text-[13px] leading-relaxed sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <span className="shrink-0 text-[11.5px] font-semibold text-[#F6BA42] sm:min-w-[128px]">
                    {kv[1].replace(/:$/, "")}
                  </span>
                  <span className="min-w-0 flex-1 text-[#EAE5DC]">
                    {renderInline(kv[2])}
                  </span>
                </li>
              );
            })}
          </ul>,
        );
      } else {
        blocks.push(
          <ul key={`ul${key++}`} className="space-y-1.5 pl-0.5">
            {items.map((it, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-[13.5px] leading-[1.6] text-[#EAE5DC]"
              >
                <span
                  aria-hidden="true"
                  className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#F6BA42]/80"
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
        <ol key={`ol${key++}`} className="space-y-2 pl-0.5">
          {items.map((it, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 text-[13.5px] leading-[1.6] text-[#EAE5DC]"
            >
              <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border border-[#35322C] bg-[#24221E] px-1 font-mono text-[10.5px] font-semibold tabular-nums text-[#F6BA42]">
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
      <p key={`p${key++}`} className="text-[13.5px] leading-[1.68] text-[#EAE5DC]">
        {renderInline(pLines.join(" "))}
      </p>,
    );
  }

  return (
    <div className="space-y-3 break-words">
      {blocks}
      {streaming ? (
        <span
          aria-hidden="true"
          className="ai-stream-caret ml-0.5 inline-block h-[14px] w-[2px] align-middle rounded-full bg-[#F6BA42]"
        />
      ) : null}
    </div>
  );
}
