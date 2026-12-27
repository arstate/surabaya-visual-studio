"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ExternalLink, FileText, Maximize2, Minimize2, X } from "lucide-react";
import { pdfDownloadUrl } from "@/components/modules/board/board-utils";

export function PdfFrameViewer({
  src,
  title,
  badge,
  heightClass = "h-[74vh] min-h-[680px] max-h-[960px]",
  actions,
}: {
  src: string;
  title: string;
  badge?: string;
  heightClass?: string;
  actions?: React.ReactNode;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen]);

  const viewerUrl = `${src}#toolbar=1&view=FitH`;

  const renderHeader = (isModal: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6E0] bg-white px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        {badge ? (
          <span className="rounded-full bg-[#141414] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
            {badge}
          </span>
        ) : null}
        <FileText className="h-4 w-4 shrink-0 text-[#BE2930]" />
        <h3 className="truncate text-xs font-bold text-[#141414] sm:text-sm">{title}</h3>
        <span className="rounded-full bg-[#FCECEC] px-2 py-0.5 text-[10px] font-semibold text-[#8E1E24]">
          PDF
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFullscreen((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:border-[#141414]/40 hover:bg-[#F7F5F2]"
          aria-label={isModal ? "Tutup layar penuh PDF" : "Buka layar penuh PDF"}
        >
          {isModal ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          <span>{isModal ? "Perkecil" : "Layar Penuh"}</span>
        </button>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#141414] hover:bg-[#F7F5F2]"
        >
          <ExternalLink className="h-3 w-3" />
          <span>Buka Tab</span>
        </a>
        <a
          href={pdfDownloadUrl(src, title)}
          download
          className="inline-flex items-center gap-1 rounded-full bg-[#141414] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#333333]"
        >
          <Download className="h-3 w-3" />
          <span>Unduh PDF</span>
        </a>
        {!isModal ? actions : null}
        {isModal ? (
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            aria-label="Tutup popup PDF"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#EAE6E0] bg-white text-[#141414] hover:bg-[#FCECEC] hover:text-[#8E1E24]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <div className="bg-[#F7F5F2]">
        {renderHeader(false)}
        <iframe
          src={viewerUrl}
          title={title}
          className={`w-full bg-white ${heightClass}`}
        />
      </div>

      {fullscreen && mounted
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Pratinjau PDF ${title}`}
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/75 p-2 backdrop-blur-xs sm:p-4"
              onClick={() => setFullscreen(false)}
            >
              <div
                className="flex h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl border border-[#EAE6E0] bg-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                {renderHeader(true)}
                <iframe
                  src={viewerUrl}
                  title={`${title} — Layar Penuh`}
                  className="h-full w-full flex-1 bg-white"
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
