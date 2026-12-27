"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { getAvatarInitials } from "@/components/ui/ProfileAvatar";
import { hasRole, formatUserRoles } from "@/lib/roles";
import type { PublicUserProfile, ReviewProject } from "@/types/studio";

type MemberCard = {
  id: string;
  name: string;
  avatarPath?: string;
  roleLabel: string;
  subRole: string;
  isApprover: boolean;
  isReviewer: boolean;
  isPic: boolean;
  contributions: string[];
};

const SHAPES: Array<{
  kind: "peanut" | "arch" | "circle" | "scallop";
  bg: string;
  ink: string;
}> = [
  { kind: "peanut", bg: "#BE2930", ink: "#FFFFFF" },
  { kind: "arch", bg: "#EF844F", ink: "#141414" },
  { kind: "circle", bg: "#F6BA42", ink: "#141414" },
  { kind: "scallop", bg: "#B6E9D2", ink: "#141414" },
];

function CutoutPortrait({
  member,
  variantIndex,
}: {
  member: MemberCard;
  variantIndex: number;
}) {
  const [imgBroken, setImgBroken] = useState(false);
  const shape = SHAPES[variantIndex % SHAPES.length];
  const initials = getAvatarInitials(member.name);

  useEffect(() => {
    setImgBroken(false);
  }, [member.avatarPath]);

  const shapeStyle: React.CSSProperties =
    shape.kind === "arch"
      ? { borderRadius: "999px 999px 28px 28px" }
      : shape.kind === "circle"
        ? { borderRadius: "999px" }
        : {};

  const maskSvg =
    shape.kind === "peanut" ? (
      <svg viewBox="0 0 180 216" className="h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id={`clip-peanut-${member.id}`}>
            <rect x="6" y="4" width="168" height="114" rx="57" />
            <rect x="6" y="98" width="168" height="114" rx="57" />
          </clipPath>
        </defs>
        <g clipPath={`url(#clip-peanut-${member.id})`}>
          <rect x="0" y="0" width="180" height="216" fill={shape.bg} />
          {member.avatarPath && !imgBroken ? (
            <image
              href={member.avatarPath}
              x="0"
              y="0"
              width="180"
              height="216"
              preserveAspectRatio="xMidYMin slice"
              onError={() => setImgBroken(true)}
            />
          ) : (
            <text
              x="90"
              y="122"
              textAnchor="middle"
              fill={shape.ink}
              fontSize="52"
              fontWeight="700"
              fontFamily="var(--font-jakarta), system-ui, sans-serif"
            >
              {initials}
            </text>
          )}
        </g>
      </svg>
    ) : shape.kind === "scallop" ? (
      <svg viewBox="0 0 180 216" className="h-full w-full" aria-hidden="true">
        <defs>
          <clipPath id={`clip-scallop-${member.id}`}>
            <rect x="6" y="4" width="168" height="78" rx="39" />
            <rect x="6" y="69" width="168" height="78" rx="39" />
            <rect x="6" y="134" width="168" height="78" rx="39" />
          </clipPath>
        </defs>
        <g clipPath={`url(#clip-scallop-${member.id})`}>
          <rect x="0" y="0" width="180" height="216" fill={shape.bg} />
          {member.avatarPath && !imgBroken ? (
            <image
              href={member.avatarPath}
              x="0"
              y="0"
              width="180"
              height="216"
              preserveAspectRatio="xMidYMin slice"
              onError={() => setImgBroken(true)}
            />
          ) : (
            <text
              x="90"
              y="122"
              textAnchor="middle"
              fill={shape.ink}
              fontSize="52"
              fontWeight="700"
              fontFamily="var(--font-jakarta), system-ui, sans-serif"
            >
              {initials}
            </text>
          )}
        </g>
      </svg>
    ) : null;

  return (
    <div className="relative mx-auto h-[216px] w-[180px] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
      {maskSvg ? (
        maskSvg
      ) : (
        <div
          className="flex h-full w-full items-center justify-center overflow-hidden"
          style={{ ...shapeStyle, backgroundColor: shape.bg, color: shape.ink }}
        >
          {member.avatarPath && !imgBroken ? (
            <img
              src={member.avatarPath}
              alt={member.name}
              onError={() => setImgBroken(true)}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <span className="text-[48px] font-bold tracking-tight">{initials}</span>
          )}
        </div>
      )}

      {member.isApprover ? (
        <span className="absolute -bottom-1.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#141414] bg-[#6DA06F] px-2.5 py-0.5 text-[10px] font-bold text-[#141414]">
          <CheckCircle2 className="h-3 w-3" />
          <span>Sudah ACC</span>
        </span>
      ) : null}
    </div>
  );
}

export function buildProjectTeamMembers(
  project: ReviewProject,
  profiles: PublicUserProfile[],
): MemberCard[] {
  const byId = new Map<string, PublicUserProfile>();
  const byName = new Map<string, PublicUserProfile>();
  for (const p of profiles) {
    byId.set(p.id, p);
    byName.set(p.name.trim().toLowerCase(), p);
  }

  const moodboard = project.moodboard ?? [];
  const storyboard = project.storyboard ?? [];
  const latestMedia = project.versions?.[project.versions.length - 1]?.media ?? [];

  const memberMap = new Map<string, MemberCard>();

  const ensure = (opts: { id?: string; name: string; avatarPath?: string; subRole?: string }) => {
    const cleanName = opts.name.trim() || "Tim IKP";
    const profile =
      (opts.id && byId.get(opts.id)) || byName.get(cleanName.toLowerCase()) || undefined;
    const key = profile?.id || cleanName.toLowerCase();
    let entry = memberMap.get(key);
    if (!entry) {
      const roles = profile ? profile.roles ?? profile.role : undefined;
      const isReviewer = Boolean(roles && hasRole(roles, "Reviewer / Atasan"));
      const isAdmin = Boolean(roles && hasRole(roles, "Admin IKP"));
      entry = {
        id: key.replace(/[^a-zA-Z0-9_-]/g, "_"),
        name: profile?.name || cleanName,
        avatarPath: profile?.avatarPath || opts.avatarPath || "",
        roleLabel: isReviewer
          ? "Reviewer / Mentor"
          : isAdmin
            ? "Admin IKP"
            : "PIC Konten",
        subRole:
          opts.subRole ||
          (roles ? formatUserRoles(roles) : "Tim IKP @surabaya"),
        isApprover: false,
        isReviewer,
        isPic: false,
        contributions: [],
      };
      memberMap.set(key, entry);
    }
    return entry;
  };

  const addContrib = (m: MemberCard, tag: string) => {
    if (!m.contributions.includes(tag)) m.contributions.push(tag);
  };

  // 1. PIC Konten
  if (project.pic) {
    const pic = ensure({ id: project.picId, name: project.pic });
    pic.isPic = true;
    pic.roleLabel = "PIC Konten";
    if (project.briefDoc?.sections?.length) addContrib(pic, "Brief");
  }

  // 1b. Pembantu produksi / Crew (mis. Kameraman, Talent, Asisten Desain)
  for (const crew of Array.isArray(project.teamRoles) ? project.teamRoles : []) {
    if (!crew?.name) continue;
    const m = ensure({ id: crew.userId, name: crew.name, subRole: crew.role });
    if (!m.isPic) {
      m.roleLabel = crew.role;
      m.subRole = "Tim Produksi";
    }
    addContrib(m, crew.role);
  }

  // 2. Moodboard contributors
  const mbCounts = new Map<string, { name: string; id?: string; avatar?: string; count: number }>();
  for (const item of moodboard) {
    const key = item.createdById || item.createdBy.trim().toLowerCase();
    const cur = mbCounts.get(key) ?? {
      name: item.createdBy,
      id: item.createdById,
      avatar: item.createdByAvatar,
      count: 0,
    };
    cur.count += 1;
    mbCounts.set(key, cur);
  }
  for (const entry of mbCounts.values()) {
    const m = ensure({ id: entry.id, name: entry.name, avatarPath: entry.avatar });
    addContrib(m, `Moodboard (${entry.count})`);
  }

  // 3. Storyboard contributors
  const sbCounts = new Map<string, { name: string; id?: string; avatar?: string; count: number }>();
  for (const scene of storyboard) {
    const key = scene.createdById || scene.createdBy.trim().toLowerCase();
    const cur = sbCounts.get(key) ?? {
      name: scene.createdBy,
      id: scene.createdById,
      avatar: scene.createdByAvatar,
      count: 0,
    };
    cur.count += 1;
    sbCounts.set(key, cur);
  }
  for (const entry of sbCounts.values()) {
    const m = ensure({ id: entry.id, name: entry.name, avatarPath: entry.avatar });
    addContrib(m, `Storyboard (${entry.count})`);
  }

  // 4. Final media uploaders
  for (const asset of latestMedia) {
    if (!asset.uploadedBy) continue;
    const m = ensure({ name: asset.uploadedBy });
    addContrib(m, "Konten Final");
  }

  // 5. Approver
  if (project.status === "acc" && project.approvedBy) {
    const ap = ensure({
      id: project.approvedById,
      name: project.approvedBy,
      avatarPath: project.approvedByAvatar,
    });
    ap.isApprover = true;
    ap.isReviewer = true;
    if (!ap.isPic) ap.roleLabel = "Reviewer / Mentor";
    addContrib(ap, "ACC Akhir");
  }

  // 6. Other Reviewer / Atasan & Admin IKP profiles so user always knows who reviews
  for (const p of profiles) {
    const roles = p.roles ?? p.role;
    if (hasRole(roles, "Reviewer / Atasan") || hasRole(roles, "Admin IKP")) {
      const m = ensure({ id: p.id, name: p.name, avatarPath: p.avatarPath });
      if (hasRole(roles, "Reviewer / Atasan") && !m.isPic) {
        m.roleLabel = "Reviewer / Mentor";
      }
    }
  }

  // Sort: PIC first, then Approver, then Reviewer, then others
  return Array.from(memberMap.values()).sort((a, b) => {
    const score = (m: MemberCard) =>
      (m.isPic ? 40 : 0) + (m.isApprover ? 30 : 0) + (m.isReviewer ? 20 : 0) + m.contributions.length;
    return score(b) - score(a);
  });
}

export function ProjectTeamModal({
  open,
  onClose,
  project,
  profiles,
}: {
  open: boolean;
  onClose: () => void;
  project: ReviewProject;
  profiles: PublicUserProfile[];
}) {
  const members = useMemo(
    () => buildProjectTeamMembers(project, profiles),
    [project, profiles],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Tim proyek ${project.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141414]/65 p-4 backdrop-blur-xs"
    >
      <div className="relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#141414] text-white shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel tim proyek"
          className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#D4CFC7] transition-colors hover:bg-white/15 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="scrollbar-thin overflow-y-auto px-6 py-8 sm:px-10 sm:py-10">
          <div className="mx-auto max-w-xl text-center">
            <span className="inline-flex items-center rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#F6BA42]">
              Tim Proyek · {project.formatLabel}
            </span>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {project.title}
            </h2>
            <p className="mt-2 text-xs text-[#A8A39B]">
              PIC Konten, kontributor tahap, dan Reviewer / Mentor yang menangani proyek ini.
            </p>
          </div>

          <div
            className={`mt-8 grid gap-x-5 gap-y-8 ${
              members.length <= 2
                ? "grid-cols-1 sm:grid-cols-2 max-w-xl mx-auto"
                : members.length === 3
                  ? "grid-cols-1 sm:grid-cols-3"
                  : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            }`}
          >
            {members.map((member, idx) => (
              <div key={member.id} className="group flex flex-col items-center text-center">
                <CutoutPortrait member={member} variantIndex={idx} />
                <h3 className="mt-4 text-sm font-bold leading-snug text-white">
                  {member.name}
                </h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-[#F6BA42]">
                  {member.roleLabel}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#A8A39B]">
                  {member.subRole}
                </p>

                {member.contributions.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap justify-center gap-1">
                    {member.contributions.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/12 bg-white/6 px-2 py-0.5 text-[10px] font-medium text-[#D4CFC7]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="mt-2.5 rounded-full border border-white/10 bg-white/4 px-2 py-0.5 text-[10px] text-[#8F8A82]">
                    {member.isReviewer && project.status === "acc"
                      ? `ACC oleh ${project.approvedBy || "Reviewer"}`
                      : member.isReviewer
                        ? "Menunggu ACC (cukup 1)"
                        : "Tim Aktif"}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
