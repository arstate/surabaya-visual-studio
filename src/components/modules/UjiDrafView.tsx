"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ScanEye, Send, Smartphone, UploadCloud } from "lucide-react";
import { DRAFT_SAMPLES, SAFE_ZONES } from "@/config/gsm";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { CopyButton } from "@/components/ui/CopyButton";
import { SlideCanvas } from "@/components/slides/SlideCanvas";
import { buildLocalDraftAudit } from "@/lib/heuristics";
import type { DraftAuditResult, PublicUserProfile, ReviewProject, SlideFormat } from "@/types/studio";

export function UjiDrafView({
  forbiddenWords,
  activeProfile,
  initialSeed,
  onCreatedReview,
}: {
  forbiddenWords: string[];
  activeProfile?: PublicUserProfile;
  initialSeed?: {
    headline: string;
    subheadline: string;
    caption: string;
    format: SlideFormat;
    score?: number;
  } | null;
  onCreatedReview?: (proj: ReviewProject) => void;
}) {
  const router = useRouter();
  const initialSample = DRAFT_SAMPLES[1]; // Reels 9:16 default matching Stitch v2 audit!
  const startFormat = initialSeed?.format ?? initialSample.format;
  const startHeadline = initialSeed?.headline ?? initialSample.headline;
  const startSubheadline = initialSeed?.subheadline ?? initialSample.subheadline;
  const startCaption = initialSeed?.caption ?? initialSample.caption;

  const [format, setFormat] = useState<SlideFormat>(startFormat);
  const [headline, setHeadline] = useState(startHeadline);
  const [subheadline, setSubheadline] = useState(startSubheadline);
  const [eyebrow, setEyebrow] = useState(initialSample.eyebrow);
  const [footer, setFooter] = useState(initialSample.footer);
  const [caption, setCaption] = useState(startCaption);
  const [imageUrl, setImageUrl] = useState(initialSample.image);
  const [isUploadedImage, setIsUploadedImage] = useState(false);
  const [showOverlayTextOnUpload, setShowOverlayTextOnUpload] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [offsetPx, setOffsetPx] = useState(initialSample.textBottomOffsetPx);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [showReelsUi, setShowReelsUi] = useState(true);
  const [loading, setLoading] = useState(false);
  const [sendingReview, setSendingReview] = useState(false);
  const [error, setError] = useState("");
  const [auditedSnapshot, setAuditedSnapshot] = useState({
    format: startFormat,
    headline: startHeadline,
    subheadline: startSubheadline,
    caption: startCaption,
    offsetPx: initialSample.textBottomOffsetPx,
  });
  const [audit, setAudit] = useState<DraftAuditResult>(() =>
    buildLocalDraftAudit({
      format: startFormat,
      headline: startHeadline,
      subheadline: startSubheadline,
      caption: startCaption,
      textBottomOffsetPx: initialSample.textBottomOffsetPx,
      forbiddenWords,
    }),
  );

  const isStale =
    format !== auditedSnapshot.format ||
    headline.trim() !== auditedSnapshot.headline.trim() ||
    subheadline.trim() !== auditedSnapshot.subheadline.trim() ||
    caption.trim() !== auditedSnapshot.caption.trim() ||
    offsetPx !== auditedSnapshot.offsetPx;

  const loadSample = (sampleId: string) => {
    const s = DRAFT_SAMPLES.find((x) => x.id === sampleId);
    if (!s) return;
    setIsUploadedImage(false);
    setShowOverlayTextOnUpload(false);
    setUploadedFile(null);
    setFormat(s.format);
    setHeadline(s.headline);
    setSubheadline(s.subheadline);
    setEyebrow(s.eyebrow);
    setFooter(s.footer);
    setCaption(s.caption);
    setImageUrl(s.image);
    setOffsetPx(s.textBottomOffsetPx);
    setAuditedSnapshot({
      format: s.format,
      headline: s.headline,
      subheadline: s.subheadline,
      caption: s.caption,
      offsetPx: s.textBottomOffsetPx,
    });
    setAudit(
      buildLocalDraftAudit({
        format: s.format,
        headline: s.headline,
        subheadline: s.subheadline,
        caption: s.caption,
        textBottomOffsetPx: s.textBottomOffsetPx,
        forbiddenWords,
      }),
    );
  };

  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    const url = URL.createObjectURL(file);
    blobUrlRef.current = url;
    setImageUrl(url);
    setUploadedFile(file);
    setIsUploadedImage(true);
    setShowOverlayTextOnUpload(false);
    setHeadline("");
    setSubheadline("");
    setEyebrow("");
    setFooter("");
    setError("");
  };

  const runAudit = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ai/uji-draf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          headline,
          subheadline,
          caption,
          textBottomOffsetPx: offsetPx,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk memeriksa draf."
            : "Peran akun Anda tidak diizinkan memeriksa draf.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menjalankan audit.");
      setAudit(json.result);
      setAuditedSnapshot({ format, headline, subheadline, caption, offsetPx });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menjalankan audit.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendToReview = async () => {
    if (!activeProfile || !onCreatedReview) return;
    setSendingReview(true);
    setError("");
    try {
      const draftTitle =
        headline.trim() ||
        uploadedFile?.name.replace(/\.[^.]+$/, "") ||
        `Draf Audit ${format === "9:16" ? "Reels" : "Feed"}`;
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draftTitle,
          format,
          pic: activeProfile.name,
          opd: activeProfile.opd,
          score: isUploadedImage ? 75 : audit.score,
          caption: caption.trim() || `Draf diuji melalui Uji Draf (${format}).`,
          slides: [
            {
              index: 1,
              eyebrow: eyebrow || "Draf Audit",
              headline: draftTitle,
              subheadline: subheadline.trim(),
              body: "",
              footer: footer || "@surabaya · #BanggaSurabaya",
              tone: format === "9:16" ? "dark" : "cream",
              wordCount: `${headline} ${subheadline}`.trim().split(/\s+/).filter(Boolean).length,
            },
          ],
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk mengirim ke Proyek."
            : "Peran akun Anda tidak diizinkan membuat proyek.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal mengirim draf ke Proyek.");
      let created = json.project as ReviewProject;
      if (uploadedFile) {
        const fd = new FormData();
        fd.append("version", "1");
        fd.append("files", uploadedFile);
        const upRes = await fetch(`/api/reviews/${created.id}/media`, {
          method: "POST",
          body: fd,
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          if (upJson.ok && upJson.project) created = upJson.project;
        }
      }
      onCreatedReview(created);
      router.push(`/review/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengirim draf ke Proyek.");
    } finally {
      setSendingReview(false);
    }
  };

  const zone = SAFE_ZONES[format];
  const scoreColor = isStale
    ? "#A8A39B"
    : audit.score >= 85
      ? "#6DA06F"
      : audit.score >= 65
        ? "#F6BA42"
        : "#BE2930";
  const headerPct = format === "9:16" ? 15.625 : 10;
  const bottomPct = format === "9:16" ? 27.08 : 10;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
      {/* Left: Canvas Preview & Controls */}
      <div className="min-w-0 space-y-4">
        <div className="card-warm p-5 xl:sticky xl:top-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#141414]">Kanvas Pemeriksaan Draf</h2>
              <p className="text-xs text-[#5C5752]">{zone.label} · {zone.summary}</p>
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer">
              <UploadCloud className="h-3.5 w-3.5 text-[#BE2930]" />
              <span>Unggah Gambar</span>
              <input type="file" accept="image/*" onChange={handleUpload} className="sr-only" />
            </label>
          </div>

          {/* Sample switchers + format toggle */}
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {DRAFT_SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => loadSample(s.id)}
                className="rounded-full border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-1 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/50 hover:bg-white cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EAE6E0] pt-3">
            <div className="inline-flex rounded-full bg-[#F7F5F2] p-0.5">
              {(["4:5", "9:16"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    setFormat(fmt);
                    setAudit(
                      buildLocalDraftAudit({
                        format: fmt,
                        headline,
                        subheadline,
                        caption,
                        textBottomOffsetPx: offsetPx,
                        forbiddenWords,
                      }),
                    );
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    format === fmt ? "bg-[#BE2930] text-white" : "text-[#5C5752] hover:text-[#141414]"
                  }`}
                >
                  {fmt === "4:5" ? "Feed 4:5" : "Reels 9:16"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowSafeZone((v) => !v)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                showSafeZone
                  ? "border-[#6DA06F] bg-[#ECF4EC] text-[#141414]"
                  : "border-[#EAE6E0] bg-white text-[#5C5752]"
              }`}
            >
              Safe-Zone {showSafeZone ? "Aktif" : "Mati"}
            </button>

            {isUploadedImage ? (
              <button
                type="button"
                onClick={() => setShowOverlayTextOnUpload((v) => !v)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  showOverlayTextOnUpload
                    ? "border-[#141414] bg-[#141414] text-white"
                    : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                Teks Uji {showOverlayTextOnUpload ? "Tampil" : "Mati"}
              </button>
            ) : null}

            {format === "9:16" ? (
              <button
                type="button"
                onClick={() => setShowReelsUi((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                  showReelsUi
                    ? "border-[#BE2930]/50 bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-white text-[#5C5752]"
                }`}
              >
                <Smartphone className="h-3 w-3" />
                <span>Tombol UI Reels</span>
              </button>
            ) : null}
          </div>

          <div className={`mx-auto mt-4 ${format === "9:16" ? "max-w-[300px]" : "max-w-[340px]"}`}>
            {isUploadedImage && !showOverlayTextOnUpload ? (
              <div
                className={`relative w-full overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#141414] ${
                  format === "9:16" ? "aspect-[9/16]" : "aspect-[4/5]"
                }`}
              >
                <img
                  src={imageUrl}
                  alt="Pratinjau poster yang diunggah"
                  className="h-full w-full object-contain bg-[#141414]"
                />
                {showSafeZone ? (
                  <div className="pointer-events-none absolute inset-0 z-20">
                    <div
                      className="absolute inset-x-0 top-0 border-b border-dashed border-[#BE2930]/90 bg-[#BE2930]/18"
                      style={{ height: `${headerPct}%` }}
                    >
                      <span className="absolute left-2 top-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                        {format === "9:16" ? "Header Y:0–300" : "Header Y:0–135"}
                      </span>
                    </div>
                    <div
                      className="absolute inset-x-2 border border-dashed border-[#6DA06F]"
                      style={{ top: `${headerPct}%`, bottom: `${bottomPct}%` }}
                    >
                      <span className="absolute right-1.5 top-1.5 rounded bg-[#6DA06F] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#141414]">
                        {format === "9:16" ? "Aman Y:300–1400" : "Aman 1080×1080"}
                      </span>
                    </div>
                    <div
                      className="absolute inset-x-0 bottom-0 border-t border-dashed border-[#BE2930]/90 bg-[#BE2930]/18"
                      style={{ height: `${bottomPct}%` }}
                    >
                      <span className="absolute left-2 bottom-1.5 rounded bg-[#141414]/85 px-1.5 py-0.5 font-mono text-[8.5px] text-white">
                        {format === "9:16" ? "UI Reels Y:1400–1920" : "Footer Y:1215–1350"}
                      </span>
                    </div>
                  </div>
                ) : null}
                {format === "9:16" && showReelsUi ? (
                  <div className="pointer-events-none absolute bottom-16 right-2.5 z-20 flex flex-col items-center gap-3 text-[9px] font-semibold text-white/90">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45">♥</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45">◎</span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45">↗</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <SlideCanvas
                slide={{
                  index: 1,
                  eyebrow,
                  headline,
                  subheadline,
                  body: "",
                  footer,
                  tone: format === "9:16" ? "dark" : "cream",
                  wordCount: `${headline} ${subheadline}`.trim().split(/\s+/).filter(Boolean).length,
                }}
                format={format}
                showSafeZone={showSafeZone}
                showReelsUi={showReelsUi}
                imageUrl={imageUrl || undefined}
                textBottomOffsetPx={offsetPx}
              />
            )}
          </div>

          {isUploadedImage ? (
            <p className="mt-3 rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] px-3 py-2 text-[11px] font-medium text-[#8B420F]">
              Mode pratinjau poster unggahan: gambar ditampilkan murni di bawah overlay safe-zone. Teks dummy telah dikosongkan.
            </p>
          ) : null}

          <label className="mt-4 block">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#5C5752]">
              <span>Simulasi posisi teks bawah (geser keluar batas aman)</span>
              <span className="font-mono font-semibold text-[#141414] tabular-nums">{offsetPx}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={48}
              value={offsetPx}
              onChange={(e) => setOffsetPx(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#BE2930]"
            />
          </label>
        </div>
      </div>

      {/* Right: Inputs + Score Ring + 3 Findings + WA Revision */}
      <div className="min-w-0 space-y-4">
        <div className={`card-warm p-5 ${isStale ? "border-[#F6BA42]/70" : ""}`}>
          {isStale ? (
            <p className="mb-3 rounded-xl border border-[#F6BA42]/60 bg-[#FEF6E4] px-3 py-2 text-[11px] font-semibold text-[#8B420F]">
              Teks atau posisi offset berubah sejak audit terakhir. Klik Periksa Draf Sekarang untuk memperbarui skor.
            </p>
          ) : null}
          {isUploadedImage ? (
            <p className="mb-3 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-[11px] font-medium text-[#5C5752]">
              Catatan jujur: server memeriksa <strong className="text-[#141414]">teks, netralitas kata, dan simulasi offset</strong> — bukan membaca piksel warna/kontras dari file poster PNG yang diunggah.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className={`flex items-center gap-3.5 ${isStale ? "opacity-70" : ""}`}>
              <ProgressRing
                value={audit.score}
                size={68}
                stroke={6.5}
                color={scoreColor}
                labelColor={audit.score >= 65 && audit.score < 85 && !isStale ? "#8B420F" : "#141414"}
              />
              <div>
                <h2 className="text-xl font-bold text-[#141414]">
                  {isStale ? `${audit.statusLabel} (Perlu Cek Ulang)` : audit.statusLabel}
                </h2>
                <p className="text-xs font-medium text-[#8B420F]">
                  Batas aman {format === "9:16" ? "Reels Y:300–1400" : "Feed Y:135–1215"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={runAudit}
                className="inline-flex items-center gap-2 rounded-full bg-[#BE2930] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanEye className="h-3.5 w-3.5" />}
                <span>{loading ? "Memeriksa..." : "Periksa Draf Sekarang"}</span>
              </button>
              {activeProfile && onCreatedReview ? (
                <button
                  type="button"
                  disabled={sendingReview}
                  onClick={() => void handleSendToReview()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-4 py-2.5 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] disabled:opacity-60 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5 text-[#BE2930]" />
                  <span>{sendingReview ? "Mengirim..." : "Kirim ke Review"}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { lbl: "Area Aman (Offset)", val: audit.safeZoneStatus },
              {
                lbl: isUploadedImage ? "Warna (Tidak Dipindai)" : "Warna Baku (Teks)",
                val: isUploadedImage ? "Manual" : `${audit.colorMatchPct}%`,
              },
              {
                lbl: isUploadedImage ? "Kontras (Tidak Dipindai)" : "Kontras (Template)",
                val: isUploadedImage ? "Manual" : audit.contrastRatio,
              },
              { lbl: "Kata Slide", val: `${audit.wordCount}/${audit.maxWords}` },
            ].map((m) => (
              <div key={m.lbl} className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3">
                <p className="text-[11px] font-medium text-[#5C5752]">{m.lbl}</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#141414] tabular-nums">
                  {m.val}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Editable Draft Copy */}
        <div className="card-warm space-y-3 p-5">
          <h3 className="text-sm font-bold text-[#141414]">Teks Draf yang Diuji</h3>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#5C5752]">Judul Slide</span>
            <input
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-sm text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#5C5752]">Subjudul / Isi Ringkas</span>
            <textarea
              rows={2}
              value={subheadline}
              onChange={(e) => setSubheadline(e.target.value)}
              className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-sm text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#5C5752]">Caption Instagram</span>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
            />
          </label>
          {error ? <p className="text-xs font-medium text-[#8E1E24]">{error}</p> : null}
        </div>

        {/* 3 Findings */}
        <div className="card-warm p-5">
          <h3 className="text-sm font-bold text-[#141414]">3 Catatan Perbaikan Prioritas</h3>
          <div className="mt-3 space-y-2.5">
            {audit.findings.map((f) => {
              const badgeCls =
                f.severity === "pass"
                  ? "bg-[#ECF4EC] text-[#141414]"
                  : f.severity === "hold"
                    ? "bg-[#FCECEC] text-[#8E1E24]"
                    : "bg-[#FEF6E4] text-[#8B420F]";
              return (
                <div
                  key={f.number}
                  className="flex items-start gap-3 rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3.5"
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${badgeCls}`}
                  >
                    {f.number}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#141414]">{f.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#5C5752]">{f.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* WhatsApp Revision Box */}
        <div className="card-warm p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#141414]">Pesan Revisi WhatsApp</h3>
            <CopyButton text={audit.waRevision} label="Salin Pesan WA" variant="dark" />
          </div>
          <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3.5 font-sans text-xs leading-relaxed text-[#141414]">
            {audit.waRevision}
          </pre>
        </div>
      </div>
    </div>
  );
}
