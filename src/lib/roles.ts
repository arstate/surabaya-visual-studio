import type { UserRole } from "@/types/studio";

export const ALL_USER_ROLES: UserRole[] = [
  "Magang / Desainer",
  "Admin IKP",
  "Reviewer / Atasan",
];

const ROLE_PRIORITY: Record<UserRole, number> = {
  "Reviewer / Atasan": 3,
  "Admin IKP": 2,
  "Magang / Desainer": 1,
};

function isValidRole(val: string): val is UserRole {
  return val === "Magang / Desainer" || val === "Admin IKP" || val === "Reviewer / Atasan";
}

export function parseUserRoles(raw?: string | string[] | null): UserRole[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const unique = new Set<UserRole>();
  for (const item of list) {
    const t = String(item || "").trim();
    if (isValidRole(t)) unique.add(t);
  }
  if (unique.size === 0) return ["Magang / Desainer"];
  return Array.from(unique).sort((a, b) => ROLE_PRIORITY[b] - ROLE_PRIORITY[a]);
}

export function serializeUserRoles(roles: UserRole[]): string {
  const norm = parseUserRoles(roles);
  return norm.join(", ");
}

export function primaryUserRole(raw?: string | string[] | null): UserRole {
  return parseUserRoles(raw)[0];
}

export function hasRole(
  roleOrRoles: string | string[] | undefined | null,
  target: UserRole,
): boolean {
  return parseUserRoles(roleOrRoles).includes(target);
}

export function formatUserRoles(
  roleOrRoles: string | string[] | undefined | null,
): string {
  return parseUserRoles(roleOrRoles).join(" · ");
}

export function isPrivilegedUserRole(
  roleOrRoles: string | string[] | undefined | null,
): boolean {
  const roles = parseUserRoles(roleOrRoles);
  return roles.includes("Admin IKP") || roles.includes("Reviewer / Atasan");
}
