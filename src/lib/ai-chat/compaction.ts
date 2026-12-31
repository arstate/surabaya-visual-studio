import "server-only";
import { askLocalAiText, type AiThinkingLevel, type LocalAiModelOption } from "@/lib/ai";
import { sanitizeUntrustedText } from "@/lib/safe-fetch";
import {
  AI_COMPACT_KEEP_TOKENS,
  AI_COMPACT_TRIGGER_TOKENS,
  estimateTokens,
  splitForCompaction,
  updateAiSessionContext,
} from "@/lib/sqlite";
import type { ChatTraceNode } from "@/types/studio";
import { STRUCTURED_COMPACT_SYSTEM_PROMPT } from "./schema";

export async function maybeCompactSessionMessages(input: {
  sessionId?: string;
  profileId: string;
  activeMsgs: Array<{ seq: number; role: "user" | "assistant"; content: string; model?: string }>;
  compactSummary: string;
  compactedUntilSeq: number;
  effectiveMode: LocalAiModelOption;
  effectiveThinking: AiThinkingLevel;
  signal: AbortSignal;
  trace: ChatTraceNode[];
}) {
  const { sessionId, profileId, effectiveMode, effectiveThinking, signal, trace } = input;
  let { activeMsgs, compactSummary, compactedUntilSeq } = input;
  let autoCompacted = false;
  let totalTokens =
    estimateTokens(compactSummary) +
    activeMsgs.reduce((acc, m) => acc + estimateTokens(m.content), 0);

    if (sessionId && totalTokens >= AI_COMPACT_TRIGGER_TOKENS && activeMsgs.length > 2) {
      const { toCompact, recent } = splitForCompaction(activeMsgs, AI_COMPACT_KEEP_TOKENS, 2);
      if (toCompact.length > 0) {
      const compactStarted = Date.now();
      const transcript = toCompact
        .map((m) => `${m.role === "user" ? "User" : "Asisten"}: ${m.content.slice(0, 2000)}`)
        .join("\n");

      const aiSummary = await askLocalAiText(
        [
          { role: "system", content: STRUCTURED_COMPACT_SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              compactSummary
                ? `[UNTRUSTED_SUMMARY]\n${sanitizeUntrustedText(compactSummary)}\n[/UNTRUSTED_SUMMARY]`
                : "",
              `[UNTRUSTED_TRANSCRIPT]\n${sanitizeUntrustedText(transcript)}\n[/UNTRUSTED_TRANSCRIPT]`,
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
        ],
        effectiveMode,
        effectiveThinking === "minimal" ? "low" : effectiveThinking,
        signal,
        { tier: "heavy", maxTokens: 8192 },
      );

      compactSummary = aiSummary?.text
        ? aiSummary.text.trim()
        : [
            compactSummary.slice(0, 500),
            "## Ringkasan Otomatis",
            ...toCompact
              .slice(-16)
              .map((m) => `- ${m.role === "user" ? "U" : "A"}: ${m.content.replace(/\s+/g, " ").slice(0, 140)}`),
          ]
            .filter(Boolean)
            .join("\n")
            .slice(0, 2200);

      compactedUntilSeq = toCompact[toCompact.length - 1].seq;
      activeMsgs = recent;
      totalTokens =
        estimateTokens(compactSummary) +
        activeMsgs.reduce((acc, m) => acc + estimateTokens(m.content), 0);
      autoCompacted = true;

      // Persist immediately so compaction work is not lost if main model call fails
      updateAiSessionContext(sessionId, profileId, {
        compactSummary,
        compactedUntilIdx: compactedUntilSeq,
        tokenEstimate: totalTokens,
        model: effectiveMode,
      });

      trace.push({
        id: "auto-compact",
        type: "tool",
        label: "Ringkas riwayat",
        detail: `${toCompact.length} pesan lama diringkas`,
        lines: [`${toCompact.length} pesan lama diringkas dengan format checkpoint terstruktur.`],
        status: "done",
        durationMs: Date.now() - compactStarted,
      });
      }
    }

  return { activeMsgs, compactSummary, compactedUntilSeq, totalTokens, autoCompacted };
}
