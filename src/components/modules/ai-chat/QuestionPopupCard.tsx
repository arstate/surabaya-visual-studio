"use client";

import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, HelpCircle, Send, X } from "lucide-react";
import type { ChatQuestionAnswer, ChatQuestionItem } from "@/types/studio";

export function QuestionPopupCard({
  questions,
  disabled = false,
  onSubmit,
  onSkip,
}: {
  questions: ChatQuestionItem[];
  disabled?: boolean;
  onSubmit: (answers: ChatQuestionAnswer[], formattedAnswer: string) => void;
  onSkip: () => void;
}) {
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [customText, setCustomText] = useState<Record<string, string>>({});

  useEffect(() => {
    setStep(0);
    setSelected({});
    setCustomText({});
  }, [questions]);

  const total = questions.length;
  const current = questions[Math.min(step, total - 1)];

  if (!current) return null;

  const curSelected = selected[current.id] ?? [];
  const curCustom = customText[current.id] ?? "";

  const toggleOption = (label: string) => {
    setSelected((prev) => {
      const existing = prev[current.id] ?? [];
      if (current.multiple) {
        return {
          ...prev,
          [current.id]: existing.includes(label)
            ? existing.filter((x) => x !== label)
            : [...existing, label],
        };
      }
      return { ...prev, [current.id]: [label] };
    });
    if (!current.multiple) {
      setCustomText((prev) => ({ ...prev, [current.id]: "" }));
    }
  };

  const hasAnswer = (q: ChatQuestionItem) =>
    (selected[q.id]?.length ?? 0) > 0 || (customText[q.id]?.trim().length ?? 0) > 0;

  const buildPayload = (): { answers: ChatQuestionAnswer[]; formatted: string; skipped: boolean } => {
    const answers: ChatQuestionAnswer[] = questions.map((q) => {
      const picked = [...(selected[q.id] ?? [])];
      const free = (customText[q.id] ?? "").trim();
      if (free) picked.push(free);
      return {
        id: q.id,
        header: q.header,
        question: q.question,
        answers: picked,
        skipped: picked.length === 0 ? true : undefined,
      };
    });
    const lines = answers
      .filter((a) => a.answers.length > 0)
      .map((a) => `- **${a.header}:** ${a.answers.join(", ")}`);
    const skipped = lines.length === 0;
    return {
      answers,
      skipped,
      formatted: skipped
        ? "Skip tanya, langsung pakai asumsi terbaikmu."
        : `Jawaban saya:\n${lines.join("\n")}\n\nSilakan lanjut sesuai detail di atas.`,
    };
  };

  const submitCurrent = () => {
    const payload = buildPayload();
    if (payload.skipped) onSkip();
    else onSubmit(payload.answers, payload.formatted);
  };

  const answeredCount = questions.filter(hasAnswer).length;
  const isLast = step === total - 1;

  return (
    <div
      role="region"
      aria-label="Pertanyaan klarifikasi AI"
      className="ai-msg-in mb-2.5 overflow-hidden rounded-2xl border border-[#BE2930]/25 bg-white shadow-[0_10px_28px_-14px_rgba(20,20,20,0.22)]"
    >
      {/* Header & Tabs */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#BE2930]" />
          {questions.map((q, idx) => {
            const active = idx === step;
            const done = hasAnswer(q);
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setStep(idx)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "bg-[#141414] text-white"
                    : done
                      ? "bg-[#EEF9F4] text-[#2E5F30] hover:bg-[#DFF3EA]"
                      : "bg-[#F2EFEA] text-[#5C5752] hover:text-[#141414]"
                }`}
              >
                {done && !active ? <Check className="h-2.5 w-2.5" /> : null}
                <span>{q.header}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onSkip}
          disabled={disabled}
          title="Lewati & pakai asumsi terbaik"
          aria-label="Lewati pertanyaan"
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F2EFEA] hover:text-[#141414] disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="px-3.5 py-3">
        <p className="text-[13px] font-semibold leading-snug text-[#141414]">
          {current.question}
          {current.multiple ? (
            <span className="ml-1.5 text-[10.5px] font-medium text-[#7A746E]">
              (boleh pilih lebih dari 1)
            </span>
          ) : null}
        </p>

        <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
          {current.options.map((opt, idx) => {
            const picked = curSelected.includes(opt.label);
            return (
              <button
                key={`${current.id}-${idx}`}
                type="button"
                disabled={disabled}
                onClick={() => toggleOption(opt.label)}
                className={`group flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                  picked
                    ? "border-[#BE2930] bg-[#FCECEC]/70 text-[#141414]"
                    : "border-[#EAE6E0] bg-[#FCFBF9] text-[#141414] hover:border-[#141414]/35 hover:bg-white"
                }`}
              >
                <span
                  className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md border text-[10px] font-bold ${
                    picked
                      ? "border-[#BE2930] bg-[#BE2930] text-white"
                      : "border-[#D6D0C7] bg-white text-[#7A746E]"
                  }`}
                >
                  {picked ? <Check className="h-2.5 w-2.5" /> : idx + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold leading-tight">{opt.label}</span>
                  {opt.description ? (
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-[#5C5752]">
                      {opt.description}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={curCustom}
          disabled={disabled}
          onChange={(e) => {
            const val = e.target.value;
            setCustomText((prev) => ({ ...prev, [current.id]: val }));
            if (!current.multiple && val.trim()) {
              setSelected((prev) => ({ ...prev, [current.id]: [] }));
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (isLast) submitCurrent();
              else setStep((s) => Math.min(total - 1, s + 1));
            } else if (e.key === "Escape") {
              onSkip();
            }
          }}
          placeholder="Atau ketik jawaban sendiri..."
          className="mt-2.5 h-9 w-full rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] px-3 text-xs text-[#141414] placeholder:text-[#8B857E] focus:border-[#BE2930]/60 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium tabular-nums text-[#5C5752]">
            {step + 1}/{total} · {answeredCount} terisi
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={onSkip}
            className="ml-1 cursor-pointer text-[11px] font-medium text-[#7A746E] underline-offset-2 hover:text-[#141414] hover:underline disabled:opacity-50"
          >
            Skip tanya
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {step > 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 text-[11px] font-semibold text-[#141414] hover:border-[#141414]/35 disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Kembali</span>
            </button>
          ) : null}

          {!isLast ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setStep((s) => Math.min(total - 1, s + 1))}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#141414] px-3.5 text-[11px] font-semibold text-white hover:bg-[#2B2B2B] disabled:opacity-50"
            >
              <span>Lanjut</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={submitCurrent}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#BE2930] px-3.5 text-[11px] font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              <span>Kirim Jawaban</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
