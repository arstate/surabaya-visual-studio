"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogOut,
  MessageSquare,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { ConfirmDeleteModal } from "@/components/ui/ConfirmDeleteModal";
import { AvatarCropModal } from "@/components/ui/AvatarCropModal";
import { Check } from "lucide-react";
import { DivisionChipPicker } from "@/components/ui/DivisionChipPicker";
import { StatusPill } from "@/components/ui/CopyButton";
import { formatShortDateId, formatTimeWib } from "@/lib/format";
import {
  ALL_USER_ROLES,
  formatUserRoles,
  hasRole,
  isPrivilegedUserRole,
  parseUserRoles,
} from "@/lib/roles";
import type { PublicUserProfile, ReviewProject, UserRole } from "@/types/studio";

export function ProfileView({
  profile,
  allProfiles,
  projects,
  onProfileUpdated,
  onSwitchAccount,
  onLogout,
}: {
  profile: PublicUserProfile;
  allProfiles: PublicUserProfile[];
  projects: ReviewProject[];
  onProfileUpdated: (next: PublicUserProfile) => void;
  onSwitchAccount: (target: PublicUserProfile) => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState(profile.name);
  const [roles, setRoles] = useState<UserRole[]>(() => parseUserRoles(profile.roles ?? profile.role));
  const [opd, setOpd] = useState(profile.opd);
  const [bio, setBio] = useState(profile.bio);

  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");

  const [saving, setSaving] = useState(false);
  const currentRoles = parseUserRoles(profile.roles ?? profile.role);
  const canToggleRole = (target: UserRole): boolean => {
    if (roles.includes(target)) return true; // can always uncheck if >1 left
    if (target === "Magang / Desainer") return true;
    if (target === "Admin IKP") return isPrivilegedUserRole(currentRoles);
    if (target === "Reviewer / Atasan") return hasRole(currentRoles, "Reviewer / Atasan");
    return false;
  };
  const toggleRole = (target: UserRole) => {
    if (!canToggleRole(target)) return;
    setRoles((prev) => {
      if (prev.includes(target)) {
        if (prev.length === 1) return prev; // keep at least 1 role
        return prev.filter((r) => r !== target);
      }
      return parseUserRoles([...prev, target]);
    });
  };
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [confirmProfileAction, setConfirmProfileAction] = useState<"avatar" | "pin" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setName(profile.name);
    setRoles(parseUserRoles(profile.roles ?? profile.role));
    setOpd(profile.opd);
    setBio(profile.bio);
  }, [profile]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setError("");
    setTimeout(() => setNotice(""), 3200);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const opdValue = opd.trim();
    if (opdValue.length < 2) {
      setError("Pilih minimal 1 bagian / bidang.");
      setSaving(false);
      return;
    }
    try {
      const res = await fetch("/api/profiles/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          roles,
          opd: opdValue,
          bio: bio.trim(),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk memperbarui profil."
            : "Peran akun Anda tidak diizinkan mengubah profil ini.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menyimpan profil.");
      onProfileUpdated(json.profile);
      showNotice("Profil diperbarui & disinkronkan ke seluruh komentar/review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelected = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError("Format foto harus PNG, JPG, atau WebP.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("Ukuran foto sumber maksimal 25 MB.");
      return;
    }
    setError("");
    setCropFile(file);
  };

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAvatar(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/profiles/avatar", { method: "POST", body: fd });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk mengunggah foto."
            : "Peran akun Anda tidak diizinkan mengunggah foto profil.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal mengunggah foto.");
      onProfileUpdated(json.profile);
      setCropFile(null);
      showNotice("Foto profil 1:1 berhasil dipotong, dikompres, dan disimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah foto.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAvatarDelete = async () => {
    setUploadingAvatar(true);
    setError("");
    try {
      const res = await fetch("/api/profiles/avatar", { method: "DELETE" });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir. Silakan masuk ulang untuk menghapus foto."
            : "Peran akun Anda tidak diizinkan menghapus foto profil.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal menghapus foto.");
      onProfileUpdated(json.profile);
      showNotice("Foto profil dihapus. Menggunakan inisial sementara.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus foto.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSavePin = async (clear = false) => {
    setPinBusy(true);
    setError("");
    try {
      const res = await fetch("/api/profiles/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          clear
            ? { clearPin: true, currentPin }
            : { currentPin, newPin },
        ),
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          res.status === 401
            ? "Sesi berakhir atau PIN saat ini tidak sesuai."
            : "Peran akun Anda tidak diizinkan mengubah PIN ini.",
        );
      }
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Gagal memperbarui PIN.");
      onProfileUpdated(json.profile);
      setCurrentPin("");
      setNewPin("");
      showNotice(clear ? "PIN dihapus. Masuk cepat aktif." : "PIN / password keamanan tersimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memperbarui PIN.");
    } finally {
      setPinBusy(false);
    }
  };

  // Activity stats integrated with ReviewProject store (including comment replies + teamRoles)
  const isMe = (authorId?: string, authorName?: string) =>
    (authorId && authorId === profile.id) ||
    (authorName || "").trim().toLowerCase() === profile.name.trim().toLowerCase() ||
    (authorName || "").trim().toLowerCase() === profile.username.trim().toLowerCase();

  const myComments = projects.flatMap((p) => {
    const direct = p.comments
      .filter((c) => isMe(c.authorId, c.author))
      .map((c) => ({
        id: c.id,
        projectId: p.id,
        projectTitle: p.title,
        slideNumber: c.slideNumber,
        text: c.text,
        createdAt: c.createdAt,
        replyTo: undefined as string | undefined,
      }));
    const replies = p.comments.flatMap((c) =>
      (c.replies ?? [])
        .filter((r) => isMe(r.authorId, r.author))
        .map((r) => ({
          id: r.id,
          projectId: p.id,
          projectTitle: p.title,
          slideNumber: c.slideNumber,
          text: r.text,
          createdAt: r.createdAt,
          replyTo: c.author,
        })),
    );
    return [...direct, ...replies];
  });
  myComments.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const myProjects = projects.filter((p) =>
    p.picId
      ? p.picId === profile.id
      : p.pic.trim().toLowerCase() === profile.name.trim().toLowerCase(),
  );

  const myCrewProjects = projects.filter((p) =>
    (Array.isArray(p.teamRoles) ? p.teamRoles : []).some(
      (tr) =>
        tr.userId === profile.id ||
        tr.name.trim().toLowerCase() === profile.name.trim().toLowerCase(),
    ),
  );

  const myApprovals = projects.filter(
    (p) =>
      p.status === "acc" &&
      (p.approvedById === profile.id ||
        (p.approvedBy || "").toLowerCase() === profile.name.toLowerCase()),
  );
  const canReviewAcc = hasRole(currentRoles, "Reviewer / Atasan");

  return (
    <div className="space-y-5">
      {notice ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#6DA06F]/40 bg-[#ECF4EC] px-4 py-2.5 text-xs font-semibold text-[#141414]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#407842]" />
          <span>{notice}</span>
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-[#BE2930]/35 bg-[#FCECEC] px-4 py-2.5 text-xs font-semibold text-[#8E1E24]">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* Left: Avatar + Profile Edit Form + PIN Security */}
        <div className="min-w-0 space-y-5">
          <section className="card-warm p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-5 border-b border-[#EAE6E0] pb-5">
              <div className="shrink-0">
                <ProfileAvatar name={profile.name} src={profile.avatarPath} size="xl" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-mono text-[11px] font-semibold text-[#8E1E24]">@{profile.username}</p>
                <h2 className="truncate text-xl font-bold text-[#141414]">{profile.name}</h2>
                <p className="text-xs font-medium text-[#5C5752]">
                  {formatUserRoles(profile.roles ?? profile.role)} · {profile.opd}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#333333]">
                    <Camera className="h-3.5 w-3.5" />
                    <span>{uploadingAvatar ? "Mengunggah..." : "Ganti Foto 1:1"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={uploadingAvatar}
                      onChange={(e) => {
                        handleAvatarSelected(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {profile.avatarPath ? (
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => setConfirmProfileAction("avatar")}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EAE6E0] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#FCECEC] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Hapus Foto</span>
                    </button>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[10.5px] text-[#5C5752]">
                  Bebas pilih PNG/JPG/WebP hingga 25 MB. Bisa crop 1:1 &amp; otomatis dikompres.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#141414]">Nama Lengkap</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3.5 py-2.5 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#141414]">Peran di Tim</span>
                  <span className="text-[10px] font-medium text-[#5C5752]">
                    Bisa pilih lebih dari satu (double jobdesk)
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_USER_ROLES.map((r) => {
                    const active = roles.includes(r);
                    const allowed = canToggleRole(r);
                    const lockedLast = active && roles.length === 1;
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={!allowed || lockedLast}
                        aria-pressed={active}
                        title={
                          !allowed
                            ? "Tidak bisa menaikkan peran sendiri ke level ini."
                            : lockedLast
                              ? "Minimal 1 peran harus aktif."
                              : undefined
                        }
                        onClick={() => toggleRole(r)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? "border-[#141414] bg-[#141414] text-white"
                            : "border-[#EAE6E0] bg-[#F7F5F2] text-[#141414] hover:border-[#BE2930]/50"
                        } disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer`}
                      >
                        {active ? <Check className="h-3 w-3" /> : null}
                        <span>{r}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <DivisionChipPicker
                label="Bagian / Bidang"
                value={opd}
                onChange={setOpd}
              />

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#141414]">Catatan Tugas Singkat</span>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Mis. Kurasi caption & cek standar warna #BanggaSurabaya..."
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] p-3 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-[11px] text-[#5C5752]">
                  Perubahan nama & foto memperbarui komentar terkait.
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE2930] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#8E1E24] disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{saving ? "Menyimpan..." : "Simpan Perubahan"}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Optional PIN / Password Security */}
          <section className="card-warm p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#141414]">
                  <KeyRound className="h-4 w-4 text-[#BE2930]" />
                  <span>PIN / Password Masuk (Opsional)</span>
                </h3>
                <p className="mt-0.5 text-xs text-[#5C5752]">
                  {profile.hasPin
                    ? "Profil ini dilindungi PIN terenkripsi. Wajib diisi saat masuk kembali."
                    : "Belum memakai PIN (mode masuk cepat). Isi minimal 4 karakter jika ingin mengunci profil."}
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                  profile.hasPin
                    ? "border-[#6DA06F]/40 bg-[#ECF4EC] text-[#141414]"
                    : "border-[#EAE6E0] bg-[#F7F5F2] text-[#5C5752]"
                }`}
              >
                {profile.hasPin ? "PIN Aktif" : "Tanpa PIN"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {profile.hasPin ? (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#141414]">PIN Saat Ini</span>
                  <input
                    type="password"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="Masukkan PIN lama..."
                    className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                  />
                </label>
              ) : null}
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#141414]">
                  {profile.hasPin ? "PIN Baru" : "Buat PIN / Password"}
                </span>
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Minimal 4 karakter..."
                  className="w-full rounded-xl border border-[#EAE6E0] bg-[#F7F5F2] px-3 py-2 text-xs text-[#141414] focus:border-[#BE2930] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pinBusy || newPin.trim().length < 4}
                onClick={() => void handleSavePin(false)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{profile.hasPin ? "Perbarui PIN" : "Aktifkan PIN"}</span>
              </button>
              {profile.hasPin ? (
                <button
                  type="button"
                  disabled={pinBusy || !currentPin.trim()}
                  onClick={() => setConfirmProfileAction("pin")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6E0] bg-white px-4 py-2 text-xs font-semibold text-[#8E1E24] hover:bg-[#FCECEC] disabled:opacity-50 cursor-pointer"
                >
                  <span>Hapus PIN</span>
                </button>
              ) : null}
            </div>
          </section>
        </div>

        {/* Right: Integrated Activity + Account Switcher */}
        <div className="min-w-0 space-y-5">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-[#EAE6E0] bg-[#FCFBF9] p-3.5">
              <p className="text-[11px] font-medium text-[#5C5752]">Komentar &amp; Balasan</p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-[#141414] tabular-nums">
                {myComments.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#F6BA42]/50 bg-[#FEF6E4] p-3.5">
              <p className="text-[11px] font-medium text-[#8B420F]">Proyek PIC</p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-[#141414] tabular-nums">
                {myProjects.length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#6DA06F]/40 bg-[#ECF4EC] p-3.5">
              <p className="text-[11px] font-medium text-[#141414]">
                {canReviewAcc ? "ACC Diberi" : "Kru Produksi"}
              </p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-[#141414] tabular-nums">
                {canReviewAcc ? myApprovals.length : myCrewProjects.length}
              </p>
            </div>
          </div>

          <section className="card-warm p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#141414]">
              <MessageSquare className="h-4 w-4 text-[#BE2930]" />
              <span>Riwayat Komentar Saya ({myComments.length})</span>
            </h3>
            <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {myComments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#EAE6E0] bg-[#F7F5F2] p-4 text-center text-xs text-[#5C5752]">
                  Belum ada komentar atas nama {profile.name}. Buka Proyek untuk memberi catatan.
                </p>
              ) : (
                myComments.slice(0, 12).map((c) => (
                  <Link
                    key={c.id}
                    href={`/review/${c.projectId}`}
                    className="block rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] p-3 transition-colors hover:border-[#BE2930]/50 hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-bold text-[#8E1E24]">
                        {c.projectTitle} · S{String(c.slideNumber).padStart(2, "0")}
                        {c.replyTo ? ` · Balas ${c.replyTo}` : ""}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#5C5752]">
                        {formatTimeWib(c.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[#141414]">{c.text}</p>
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="card-warm p-5">
            <h3 className="text-sm font-bold text-[#141414]">
              Proyek Terkait ({myProjects.length})
            </h3>
            <div className="mt-3 space-y-2">
              {myProjects.length === 0 ? (
                <p className="text-xs text-[#5C5752]">Belum ada proyek yang dipegang sebagai PIC.</p>
              ) : (
                myProjects.slice(0, 5).map((p) => (
                  <Link
                    key={p.id}
                    href={`/review/${p.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#EAE6E0] bg-[#FCFBF9] px-3 py-2.5 hover:border-[#BE2930]/50 hover:bg-white"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#141414]">{p.title}</p>
                      <p className="text-[10.5px] text-[#5C5752]">
                        v{p.currentVersion} · {formatShortDateId(p.updatedAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusPill status={p.status} />
                      <ExternalLink className="h-3.5 w-3.5 text-[#5C5752]" />
                    </div>
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="card-warm p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#141414]">
                <UserPlus className="h-4 w-4 text-[#BE2930]" />
                <span>Anggota Tim Terdaftar ({allProfiles.length})</span>
              </h3>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1 rounded-full border border-[#BE2930]/35 bg-[#FCECEC] px-3 py-1 text-[11px] font-semibold text-[#8E1E24] hover:bg-[#BE2930] hover:text-white cursor-pointer"
              >
                <LogOut className="h-3 w-3" />
                <span>Keluar</span>
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {allProfiles.map((p) => {
                const isMe = p.id === profile.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2.5 rounded-xl border p-2.5 ${
                      isMe ? "border-[#BE2930]/50 bg-[#FCECEC]/50" : "border-[#EAE6E0] bg-[#FCFBF9]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ProfileAvatar name={p.name} src={p.avatarPath} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#141414]">{p.name}</p>
                        <p className="truncate text-[10.5px] text-[#5C5752]">{formatUserRoles(p.roles ?? p.role)}</p>
                      </div>
                    </div>
                    {isMe ? (
                      <span className="rounded-full bg-[#141414] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        Aktif
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSwitchAccount(p)}
                        className="rounded-full border border-[#EAE6E0] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#141414] hover:border-[#BE2930]/50 cursor-pointer"
                      >
                        Ganti
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      <AvatarCropModal
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onConfirm={(compressed) => handleAvatarUpload(compressed)}
      />

      <ConfirmDeleteModal
        open={confirmProfileAction !== null}
        title={confirmProfileAction === "pin" ? "Hapus PIN Keamanan?" : "Hapus Foto Profil?"}
        description={
          confirmProfileAction === "pin"
            ? "Jika PIN dihapus, akun bisa masuk langsung tanpa verifikasi PIN."
            : "Foto profil akan dihapus dan diganti avatar inisial sementara."
        }
        busy={uploadingAvatar || pinBusy}
        onCancel={() => setConfirmProfileAction(null)}
        onConfirm={async () => {
          const action = confirmProfileAction;
          setConfirmProfileAction(null);
          if (action === "avatar") await handleAvatarDelete();
          if (action === "pin") await handleSavePin(true);
        }}
      />
    </div>
  );
}
