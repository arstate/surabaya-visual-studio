"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";

interface AvatarCropModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (compressedFile: File) => void | Promise<void>;
}

const PREVIEW_SIZE = 280;
const OUTPUT_SIZE = 512;
const TARGET_MAX_BYTES = 400 * 1024;

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function compressCanvasToAvatarFile(canvas: HTMLCanvasElement, origName: string): Promise<File> {
  const base = origName.replace(/\.[^.]+$/, "") || "avatar";
  const qualities = [0.88, 0.78, 0.68, 0.56];

  for (const q of qualities) {
    const webp = await canvasToBlob(canvas, "image/webp", q);
    if (webp && webp.size <= TARGET_MAX_BYTES) {
      return new File([webp], `${base}.webp`, { type: "image/webp" });
    }
  }
  for (const q of qualities) {
    const jpg = await canvasToBlob(canvas, "image/jpeg", q);
    if (jpg && jpg.size <= TARGET_MAX_BYTES) {
      return new File([jpg], `${base}.jpg`, { type: "image/jpeg" });
    }
  }
  const fallback = (await canvasToBlob(canvas, "image/jpeg", 0.5)) ?? (await canvasToBlob(canvas, "image/png", 0.9));
  if (!fallback) throw new Error("Gagal memproses gambar.");
  const ext = fallback.type === "image/png" ? "png" : "jpg";
  return new File([fallback], `${base}.${ext}`, { type: fallback.type });
}

export function AvatarCropModal({ file, onCancel, onConfirm }: AvatarCropModalProps) {
  const [mounted, setMounted] = useState(false);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!file) {
      setImgEl(null);
      return;
    }
    setErr("");
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.onerror = () => setErr("Gagal membaca berkas gambar.");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgEl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = PREVIEW_SIZE * dpr;
    canvas.height = PREVIEW_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.fillStyle = "#F7F5F2";
    ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);

    const rad = (rotation * Math.PI) / 180;
    const swapped = rotation % 180 !== 0;
    const iw = swapped ? imgEl.naturalHeight : imgEl.naturalWidth;
    const ih = swapped ? imgEl.naturalWidth : imgEl.naturalHeight;
    const baseScale = Math.max(PREVIEW_SIZE / iw, PREVIEW_SIZE / ih);
    const drawScale = baseScale * zoom;

    ctx.save();
    ctx.translate(PREVIEW_SIZE / 2 + offset.x, PREVIEW_SIZE / 2 + offset.y);
    ctx.rotate(rad);
    ctx.scale(drawScale, drawScale);
    ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
    ctx.restore();
  }, [imgEl, zoom, rotation, offset]);

  const handleSave = async () => {
    if (!imgEl || !file) return;
    setSaving(true);
    setErr("");
    try {
      const out = document.createElement("canvas");
      out.width = OUTPUT_SIZE;
      out.height = OUTPUT_SIZE;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("Canvas tidak tersedia.");

      const ratio = OUTPUT_SIZE / PREVIEW_SIZE;
      const rad = (rotation * Math.PI) / 180;
      const swapped = rotation % 180 !== 0;
      const iw = swapped ? imgEl.naturalHeight : imgEl.naturalWidth;
      const ih = swapped ? imgEl.naturalWidth : imgEl.naturalHeight;
      const baseScale = Math.max(PREVIEW_SIZE / iw, PREVIEW_SIZE / ih);
      const drawScale = baseScale * zoom * ratio;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.save();
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
      ctx.rotate(rad);
      ctx.scale(drawScale, drawScale);
      ctx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);
      ctx.restore();

      const compressed = await compressCanvasToAvatarFile(out, file.name);
      await onConfirm(compressed);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal memotong & mengompres foto.");
    } finally {
      setSaving(false);
    }
  };

  if (!file || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Potong dan kompres foto profil"
      className="ai-backdrop-in fixed inset-0 z-[130] flex items-center justify-center bg-[#141414]/60 p-4"
      onClick={() => {
        if (!saving) onCancel();
      }}
    >
      <div
        className="ai-modal-in w-full max-w-md rounded-[24px] border border-[#EAE6E0] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#EAE6E0] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#141414]">Atur &amp; Potong Foto 1:1</h3>
            <p className="text-[11px] text-[#5C5752]">
              Geser posisi, atur zoom, lalu simpan. Otomatis dikompres ke 512×512 WebP.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            aria-label="Tutup editor foto"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center">
          <div
            className="relative overflow-hidden rounded-2xl border border-[#EAE6E0] bg-[#F7F5F2] touch-none select-none cursor-grab active:cursor-grabbing"
            style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: offset.x,
                origY: offset.y,
              };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              setOffset({
                x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
              });
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
          >
            <canvas ref={canvasRef} style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }} />
            <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-black/15" />
            <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/75 shadow-[0_0_0_9999px_rgba(20,20,20,0.22)]" />
          </div>

          <div className="mt-4 flex w-full items-center gap-3">
            <ZoomOut className="h-4 w-4 shrink-0 text-[#5C5752]" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Perbesar foto"
              className="w-full accent-[#BE2930]"
            />
            <ZoomIn className="h-4 w-4 shrink-0 text-[#5C5752]" />
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              title="Putar 90°"
              aria-label="Putar 90 derajat"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:bg-white cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-[10.5px] text-[#5C5752]">
            Berkas asli: {(file.size / (1024 * 1024)).toFixed(2)} MB · Hasil otomatis &lt; 400 KB
          </p>
          {err ? <p className="mt-2 text-xs font-semibold text-[#8E1E24]">{err}</p> : null}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#EAE6E0] pt-3.5">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || !imgEl}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            <span>{saving ? "Mengompres..." : "Simpan Foto"}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
