"use client";

import { useEffect, useState } from "react";
import { X, Save, CheckCircle2, Cpu, ShieldAlert } from "lucide-react";
import type { StudioSettings } from "@/types/studio";

export function SettingsModal({
  open,
  onClose,
  settings,
  aiOnline,
  aiModels,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  settings: StudioSettings;
  aiOnline: boolean;
  aiModels: string[];
  onSaved: (next: StudioSettings) => void;
}) {
  const [wordsText, setWordsText] = useState(settings.forbiddenWords.join(", "));
  const [mode, setMode] = useState<"auto" | "offline">(settings.preferredAiMode);
  const [defaultPic, setDefaultPic] = useState(settings.defaultPic);
  const [defaultOpd, setDefaultOpd] = useState(settings.defaultOpd);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (open) {
      setWordsText(settings.forbiddenWords.join(", "));
      setMode(settings.preferredAiMode);
      setDefaultPic(settings.defaultPic);
      setDefaultOpd(settings.defaultOpd);
      setSavedMsg("");
      setErrorMsg("");
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg("");
    setSavedMsg("");
    const forbiddenWords = wordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forbiddenWords,
          preferredAiMode: mode,
          defaultPic: defaultPic.trim() || "Bachtiar",
          defaultOpd: defaultOpd.trim() || "Bidang IKP Diskominfo Surabaya",
        }),
      });
      const json = await res.json().catch(() => ({} as { ok?: boolean; error?: string; settings?: StudioSettings }));
      if (!res.ok || !json.ok) {
        if (res.status === 401) {
          throw new Error(json.error || "Sesi belum aktif. Silakan masuk ke profil terlebih dahulu.");
        }
        if (res.status === 403) {
          throw new Error(
            json.error || "Akses ditolak: hanya Admin IKP atau Reviewer / Atasan yang dapat mengubah pengaturan.",
          );
        }
        throw new Error(json.error || `Gagal menyimpan pengaturan (HTTP ${res.status}).`);
      }
      if (json.settings) onSaved(json.settings);
      setSavedMsg("Pengaturan tersimpan.");
      setTimeout(() => {
        setSavedMsg("");
        onClose();
      }, 900);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Gagal menyimpan pengaturan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/45 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Surabaya Visual Studio"
        className="w-full max-w-lg rounded-2xl border border-[#EAE6E0] bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#141414]">Pengaturan Studio</h2>
            <p className="mt-0.5 text-xs text-[#5C5752]">
              Pengaturan asisten, koneksi Instagram (hanya baca), dan daftar kata terlarang.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="rounded-lg p-1.5 text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {/* Status Koneksi */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141414]">
                <Cpu className="h-3.5 w-3.5 text-[#BE2930]" />
                <span>Asisten AI Lokal</span>
              </div>
              <p className="mt-1 text-[11px] text-[#5C5752]">
                {aiOnline ? "Aktif" : "Nonaktif — memakai aturan dasar"}
              </p>
            </div>
            <div className="rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141414]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#6DA06F]" />
                <span>Koneksi Instagram</span>
              </div>
              <p className="mt-1 text-[11px] text-[#5C5752]">
                Hanya baca untuk akun @surabaya.
              </p>
            </div>
          </div>

          {/* Mode AI */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#141414]">Mode Asisten</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("auto")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === "auto"
                    ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-white text-[#5C5752] hover:bg-[#F7F5F2]"
                }`}
              >
                Otomatis (AI + Aturan Dasar)
              </button>
              <button
                type="button"
                onClick={() => setMode("offline")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === "offline"
                    ? "border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                    : "border-[#EAE6E0] bg-white text-[#5C5752] hover:bg-[#F7F5F2]"
                }`}
              >
                Aturan Dasar Cepat
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#141414]">PIC Bawaan</span>
              <input
                value={defaultPic}
                onChange={(e) => setDefaultPic(e.target.value)}
                className="w-full rounded-xl border border-[#EAE6E0] bg-white px-3 py-2 text-sm text-[#141414] focus:border-[#BE2930] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#141414]">Unit OPD Bawaan</span>
              <input
                value={defaultOpd}
                onChange={(e) => setDefaultOpd(e.target.value)}
                className="w-full rounded-xl border border-[#EAE6E0] bg-white px-3 py-2 text-sm text-[#141414] focus:border-[#BE2930] focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#141414]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#8E1E24]" />
              <span>Kata Terlarang (pisahkan dengan koma)</span>
            </span>
            <textarea
              rows={3}
              value={wordsText}
              onChange={(e) => setWordsText(e.target.value)}
              className="w-full rounded-xl border border-[#EAE6E0] bg-white p-3 text-xs leading-relaxed text-[#141414] focus:border-[#BE2930] focus:outline-none"
            />
          </label>

          {errorMsg ? <p className="text-xs font-medium text-[#8E1E24]">{errorMsg}</p> : null}
          {savedMsg ? <p className="text-xs font-medium text-[#141414]">{savedMsg}</p> : null}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#141414] hover:bg-[#F7F5F2] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Menyimpan..." : "Simpan Pengaturan"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
