"use client";

import {
  LayoutDashboard,
  FolderKanban,
  ScanEye,
  BookOpen,
  Radar,
  BarChart3,
  Bot,
  Settings,
  X,
} from "lucide-react";
import { ProfileAvatar } from "@/components/ui/ProfileAvatar";
import { formatUserRoles } from "@/lib/roles";
import type { PublicUserProfile, StudioModule } from "@/types/studio";

export interface NavItemDef {
  id: StudioModule;
  label: string;
  short: string;
  icon: typeof LayoutDashboard;
}

export interface NavGroupDef {
  id: string;
  label: string;
  items: NavItemDef[];
}

export const NAV_GROUPS: NavGroupDef[] = [
  {
    id: "utama",
    label: "Utama",
    items: [
      { id: "beranda", label: "Beranda", short: "Beranda", icon: LayoutDashboard },
      { id: "chat", label: "Agent Only", short: "Agent Only", icon: Bot },
    ],
  },
  {
    id: "produksi",
    label: "Produksi",
    items: [
      { id: "radar", label: "Radar & Ide", short: "Radar", icon: Radar },
      { id: "review", label: "Proyek", short: "Proyek", icon: FolderKanban },
      { id: "uji", label: "Uji Draf", short: "Uji Draf", icon: ScanEye },
    ],
  },
  {
    id: "data",
    label: "Data & Acuan",
    items: [
      { id: "performa", label: "Performa & Arsip", short: "Performa", icon: BarChart3 },
      { id: "panduan", label: "Panduan GSM", short: "Panduan", icon: BookOpen },
    ],
  },
];

export const NAV_ITEMS: NavItemDef[] = NAV_GROUPS.flatMap((g) => g.items);

export function Sidebar({
  active,
  profile,
  onSelect,
  onOpenSettings,
  pendingReviewCount,
  mobileOpen,
  onCloseMobile,
}: {
  active: StudioModule;
  profile: PublicUserProfile;
  onSelect: (id: StudioModule) => void;
  onOpenSettings: () => void;
  pendingReviewCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const navContent = (
    <aside className="flex h-full w-[228px] shrink-0 flex-col rounded-[22px] bg-[#111111] p-4 text-white [@media(max-height:660px)]:p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1">
            <img
              src="/assets/logos/07_monogram_B_red_BE2930.svg"
              alt="Monogram #BanggaSurabaya"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-white">Surabaya Studio</p>
            <p className="truncate text-[11px] font-medium text-[#A8A39B]">@surabaya · IKP</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup menu"
          className="rounded-lg p-1 text-[#A8A39B] hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="scrollbar-thin mt-5 flex-1 space-y-4 overflow-y-auto pr-0.5 [@media(max-height:660px)]:mt-3 [@media(max-height:660px)]:space-y-2.5" aria-label="Navigasi utama">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8F8A82]">
              {group.label}
            </p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                active === item.id || (item.id === "review" && active === "brief");
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => {
                    onSelect(item.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer [@media(max-height:660px)]:py-1.5 [@media(max-height:660px)]:text-[12.5px] ${
                    isActive
                      ? "bg-[#BE2930] text-white font-semibold"
                      : "text-[#D4CFC7] hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === "review" && pendingReviewCount > 0 ? (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-semibold tabular-nums ${
                        isActive ? "bg-white text-[#8E1E24]" : "bg-[#F6BA42] text-[#141414]"
                      }`}
                    >
                      {pendingReviewCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-4 space-y-2.5 [@media(max-height:660px)]:mt-2 [@media(max-height:660px)]:space-y-1.5">
        <button
          type="button"
          onClick={() => {
            onSelect("profil");
            onCloseMobile();
          }}
          aria-current={active === "profil" ? "page" : undefined}
          title="Buka halaman edit profil & riwayat aktivitas"
          className={`group flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors cursor-pointer ${
            active === "profil"
              ? "border-[#BE2930] bg-[#BE2930]/20"
              : "border-white/10 bg-[#1B1B1B] hover:border-[#F6BA42]/60 hover:bg-[#232323]"
          }`}
        >
          <ProfileAvatar name={profile.name} src={profile.avatarPath} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold leading-tight text-white">{profile.name}</p>
            <p className="mt-0.5 truncate text-[10.5px] font-medium text-[#A8A39B]">
              {formatUserRoles(profile.roles ?? profile.role)}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold text-[#F6BA42] group-hover:underline">
              Edit Profil
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] font-medium text-[#D4CFC7] transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span>Pengaturan</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:h-full lg:shrink-0">{navContent}</div>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#141414]/60" onClick={onCloseMobile} />
          <div className="relative z-10 p-3 h-full">{navContent}</div>
        </div>
      ) : null}
    </>
  );
}
