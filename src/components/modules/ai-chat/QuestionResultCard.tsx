"use client";

import { CheckCircle2, SkipForward } from "lucide-react";
import type { ChatQuestionAnswer } from "@/types/studio";

export function QuestionResultCard({
  answers,
  status,
}: {
  answers?: ChatQuestionAnswer[];
  status: "answered" | "skipped";
}) {
  const isSkipped = status === "skipped";
  const items = Array.isArray(answers) ? answers : [];

  return (
    <div
      role="region"
      aria-label={isSkipped ? "Pertanyaan dilewati" : "Detail yang dikunci"}
      className="mt-2.5 overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#EAE6E0] px-3.5 py-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#141414]">
          {isSkipped ? (
            <SkipForward className="h-3.5 w-3.5 text-[#7A746E]" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-[#2E5F30]" aria-hidden="true" />
          )}
          <span>{isSkipped ? "Pertanyaan dilewati" : "Detail yang dikunci"}</span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            isSkipped
              ? "bg-[#F2EFEA] text-[#5C5752]"
              : "bg-[#EEF9F4] text-[#2E5F30]"
          }`}
        >
          {isSkipped ? "Pakai asumsi AI" : `${items.length} terjawab`}
        </span>
      </div>

      {isSkipped || items.length === 0 ? (
        <p className="px-3.5 py-2.5 text-[12px] leading-relaxed text-[#5C5752]">
          Lanjut memakai asumsi terbaik sesuai konteks proyek dan aturan GSM @surabaya.
        </p>
      ) : (
        <div className="divide-y divide-[#EFECE6]">
          {items.map((item) => {
            const hasAns = item.answers && item.answers.length > 0 && !item.skipped;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-1 px-3.5 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7A746E]">
                    {item.header}
                  </p>
                  {item.question ? (
                    <p className="mt-0.5 text-[11.5px] leading-snug text-[#5C5752]">
                      {item.question}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1 sm:max-w-[52%] sm:justify-end">
                  {hasAns ? (
                    item.answers.map((ans, idx) => (
                      <span
                        key={`${item.id}-${idx}`}
                        className="inline-flex items-center rounded-full border border-[#BE2930]/20 bg-white px-2.5 py-0.5 text-[11.5px] font-semibold text-[#141414]"
                      >
                        {ans}
                      </span>
                    ))
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-[#F2EFEA] px-2.5 py-0.5 text-[11px] font-medium text-[#7A746E]">
                      Dilewati
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
