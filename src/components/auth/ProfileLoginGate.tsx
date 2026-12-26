"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Plus, ShieldCheck, UserCheck } from "lucide-react";
import { DivisionChipPicker } from "@/components/ui/DivisionChipPicker";
import type { PublicUserProfile } from "@/types/studio";

export function ProfileLoginGate({
  profiles: initialProfiles,
  onAuthenticated,
}: {
  profiles: PublicUserProfile[];
  onAuthenticated: (profile: PublicUserProfile, allProfiles: PublicUserProfile[]) => void;
}) {
  const [profiles, setProfiles] = useState<PublicUserProfile[]>(initialProfiles);
  const [mode, setMode] = useState<"masuk" | "daftar">("masuk");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Login form state
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Register form state
  const [regName, setRegName] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regOpd, setRegOpd] = useState("Tim Medsos — Bidang IKP");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [showRegPw, setShowRegPw] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = loginUsername.trim().toLowerCase();
    if (!uname) {
      setError("Masukkan username terlebih dahulu.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: uname, pin: loginPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        if (res.status === 401) {
          setError(json.error || "Username atau password salah.");
        } else if (res.status === 403) {
          setError(json.error || "Akses ke akun ini ditolak.");
        } else if (res.status === 429) {
          setError(json.error || "Terlalu banyak percobaan gagal. Coba lagi nanti.");
        } else {
          setError(json.error || "Gagal masuk. Periksa kembali username dan password.");
        }
        return;
      }
      onAuthenticated(json.profile, profiles);
    } catch {
      setError("Koneksi terputus saat masuk ke akun.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = regName.trim();
    const uname = regUsername.trim().toLowerCase();
    if (name.length < 2) {
      setError("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (uname.length < 3) {
      setError("Username minimal 3 karakter.");
      return;
    }
    if (regPassword.length < 4) {
      setError("Password minimal 4 karakter.");
      return;
    }
    if (regPassword !== regConfirm) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    const finalOpd = regOpd.trim();
    if (finalOpd.length < 2) {
      setError("Pilih minimal 1 bagian / bidang.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          username: uname,
          role: "Magang / Desainer",
          opd: finalOpd,
          pin: regPassword,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setError(json.error || "Gagal membuat akun baru.");
        return;
      }
      const created = json.profile as PublicUserProfile;
      const nextList = profiles.some((p) => p.id === created.id)
        ? profiles
        : [...profiles, created];
      setProfiles(nextList);
      onAuthenticated(created, nextList);
    } catch {
      setError("Koneksi terputus saat membuat akun.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#F2EFEA] p-4 sm:p-6">
      <div className="w-full max-w-4xl overflow-hidden rounded-[28px] border border-[#EAE6E0] bg-white shadow-[0_18px_50px_rgba(20,20,20,0.08)]">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          {/* Left Identity Panel */}
          <div className="flex flex-col justify-between bg-[#111111] p-7 text-white sm:p-9">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5">
                  <img
                    src="/assets/logos/07_monogram_B_red_BE2930.svg"
                    alt="Monogram #BanggaSurabaya"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div>
                  <p className="text-sm font-bold leading-tight text-white">Surabaya Visual Studio</p>
                  <p className="text-[11px] font-medium text-[#A8A39B]">@surabaya · Bidang IKP</p>
                </div>
              </div>

              <h1 className="mt-8 text-balance text-2xl font-bold leading-tight tracking-tight text-white sm:text-[26px]">
                {mode === "masuk" ? "Masuk ke Akun Tim" : "Buat Akun Baru"}
              </h1>
              <p className="mt-3 text-xs leading-relaxed text-[#CFC9BF]">
                {mode === "masuk"
                  ? "Masukkan username dan password Anda untuk mengakses brief, uji draf, dan ruang review @surabaya."
                  : "Daftarkan akun anggota baru dengan username dan password untuk langsung ikut berkolaborasi."}
              </p>
            </div>

            <div className="mt-8 space-y-2.5 border-t border-white/10 pt-5 text-[11px] text-[#CFC9BF]">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 shrink-0 text-[#F6BA42]" />
                <span>Nama, jabatan, dan foto profil terhubung ke komentar</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#6DA06F]" />
                <span>Password terenkripsi aman di server</span>
              </div>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 shrink-0 text-[#EF844F]" />
                <span>Akun baru otomatis terdaftar sebagai Magang / Desainer</span>
              </div>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("masuk");
                      setError("");
                    }}
                    className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mode === "masuk" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("daftar");
                      setError("");
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mode === "daftar" ? "bg-[#141414] text-white" : "text-[#5C5752] hover:text-[#141414]"
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Buat Akun</span>
                  </button>
                </div>
              </div>

              {error ? (
                <div className="mt-4 rounded-xl border border-[#BE2930]/35 bg-[#FCECEC] px-3.5 py-2.5 text-xs font-semibold text-[#8E1E24]">
                  {error}
                </div>
              ) : null}

              {mode === "masuk" ? (
                <form onSubmit={handleLogin} className="mt-6 space-y-4">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#141414]">Username</span>
                    <input
                      type="text"
                      required
                      autoFocus
                      autoComplete="username"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))}
                      placeholder="Masukkan username..."
                      className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2.5 font-mono text-sm text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#141414]">Password</span>
                    <div className="relative">
                      <input
                        type={showLoginPw ? "text" : "password"}
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Masukkan password..."
                        className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] py-2.5 pl-3.5 pr-10 text-sm text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#5C5752] hover:bg-white hover:text-[#141414] cursor-pointer"
                        aria-label={showLoginPw ? "Sembunyikan password" : "Lihat password"}
                      >
                        {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={busy || !loginUsername.trim()}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#BE2930] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{busy ? "Memeriksa..." : "Masuk"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>

                  <p className="pt-1 text-center text-xs text-[#5C5752]">
                    Belum punya akun?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("daftar");
                        setError("");
                      }}
                      className="font-semibold text-[#BE2930] hover:underline cursor-pointer"
                    >
                      Buat akun baru
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="mt-5 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[#141414]">Nama Lengkap</span>
                      <input
                        required
                        autoFocus
                        value={regName}
                        onChange={(e) => {
                          setRegName(e.target.value);
                          if (!regUsername) {
                            setRegUsername(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, ".")
                                .replace(/^\.+|\.+$/g, "")
                                .slice(0, 20),
                            );
                          }
                        }}
                        placeholder="Mis. Rina Putri"
                        className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[#141414]">Username</span>
                      <input
                        required
                        autoComplete="username"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))}
                        placeholder="rina.putri"
                        className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 font-mono text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                      />
                    </label>
                  </div>

                  <DivisionChipPicker
                    label="Bagian / Bidang"
                    value={regOpd}
                    onChange={setRegOpd}
                    compact
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[#141414]">
                        Password <span className="font-normal text-[#5C5752]">(min. 4 karakter)</span>
                      </span>
                      <div className="relative">
                        <input
                          required
                          minLength={4}
                          type={showRegPw ? "text" : "password"}
                          autoComplete="new-password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Buat password..."
                          className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] py-2 pl-3 pr-9 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPw((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#5C5752] hover:bg-white hover:text-[#141414] cursor-pointer"
                          aria-label={showRegPw ? "Sembunyikan password" : "Lihat password"}
                        >
                          {showRegPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[#141414]">Ulangi Password</span>
                      <input
                        required
                        minLength={4}
                        type={showRegPw ? "text" : "password"}
                        autoComplete="new-password"
                        value={regConfirm}
                        onChange={(e) => setRegConfirm(e.target.value)}
                        placeholder="Ketik ulang password..."
                        className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#BE2930] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
                  >
                    <span>{busy ? "Membuat Akun..." : "Buat Akun & Langsung Masuk"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
            </div>

            <p className="mt-6 border-t border-[#EAE6E0] pt-3.5 text-[11px] text-[#5C5752]">
              Peran baru otomatis sebagai Magang / Desainer. Foto profil bisa diunggah setelah masuk.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
