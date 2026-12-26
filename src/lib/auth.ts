import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getOrCreateAppSecret, getPublicProfileById, getRawProfileById } from "@/lib/sqlite";
import { isPrivilegedUserRole } from "@/lib/roles";
import type { PublicUserProfile } from "@/types/studio";

export const PROFILE_COOKIE_NAME = "svs_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE * 1000;

function getSessionSecret(): string {
  return getOrCreateAppSecret("session_hmac_secret", () => randomBytes(32).toString("hex"));
}

function getPinFingerprint(pinHash: string): string {
  return createHmac("sha256", getSessionSecret()).update(`pin:${pinHash || "none"}`).digest("base64url").slice(0, 12);
}

export function hashPin(pin: string): string {
  const clean = pin.trim();
  if (!clean) return "";
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(clean, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, "hex");
  const actual = scryptSync(pin.trim(), salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function signSessionToken(profileId: string, pinHash = ""): string {
  const exp = Date.now() + SESSION_MAX_AGE_MS;
  const pfp = getPinFingerprint(pinHash);
  const payload = `${profileId}.${exp}.${pfp}`;
  const sig = createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [profileId, expStr, pfp, sig] = parts;
  if (!profileId || !expStr || !pfp || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;
  const payload = `${profileId}.${expStr}.${pfp}`;
  const expectedSig = createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const raw = getRawProfileById(profileId);
  if (!raw) return null;
  const currentPfp = getPinFingerprint(raw.pin_hash);
  const pa = Buffer.from(pfp);
  const pb = Buffer.from(currentPfp);
  if (pa.length !== pb.length || !timingSafeEqual(pa, pb)) return null;
  return profileId;
}

export function buildSessionCookieOptions(req?: Request) {
  let isHttps = false;
  if (req) {
    const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0]?.trim().toLowerCase();
    if (proto === "https") {
      isHttps = true;
    } else {
      try {
        isHttps = new URL(req.url).protocol === "https:";
      } catch {
        isHttps = false;
      }
    }
  }
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  };
}

export function isPrivilegedRole(role: string | string[] | undefined): boolean {
  return isPrivilegedUserRole(role);
}

// Simple in-memory login throttle per client+profile (local studio guardrail)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_FAILS = 8;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;

const TRUST_PROXY = process.env.SVS_TRUST_PROXY === "1";

export function getLoginThrottleKey(req: Request, identifier: string): string {
  const idPart = identifier.trim().toLowerCase() || "unknown";
  if (TRUST_PROXY) {
    const ip =
      (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "local")
        .split(",")[0]
        ?.trim() || "local";
    return `${ip}:${idPart}`;
  }
  return `direct:${idPart}`;
}

export function isLoginRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (entry && now <= entry.resetAt && entry.count >= MAX_LOGIN_FAILS) return true;
  if (entry && now > entry.resetAt) loginAttempts.delete(key);
  // Also enforce global per-identifier limit regardless of client IP header
  const idOnly = `id:${key.slice(key.indexOf(":") + 1)}`;
  const idEntry = loginAttempts.get(idOnly);
  if (idEntry && now <= idEntry.resetAt && idEntry.count >= MAX_LOGIN_FAILS * 2) return true;
  if (idEntry && now > idEntry.resetAt) loginAttempts.delete(idOnly);
  return false;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const keys = [key, `id:${key.slice(key.indexOf(":") + 1)}`];
  for (const k of keys) {
    const entry = loginAttempts.get(k);
    if (!entry || now > entry.resetAt) {
      loginAttempts.set(k, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    } else {
      entry.count += 1;
    }
  }
  if (loginAttempts.size > 500) {
    for (const [k, v] of loginAttempts) {
      if (now > v.resetAt) loginAttempts.delete(k);
    }
  }
}

export function clearLoginFailure(key: string): void {
  loginAttempts.delete(key);
  loginAttempts.delete(`id:${key.slice(key.indexOf(":") + 1)}`);
}

export async function getActiveProfile(): Promise<PublicUserProfile | null> {
  const store = await cookies();
  const rawToken = store.get(PROFILE_COOKIE_NAME)?.value;
  const profileId = verifySessionToken(rawToken);
  if (!profileId) return null;
  return getPublicProfileById(profileId);
}

export async function getActiveRawProfile() {
  const store = await cookies();
  const rawToken = store.get(PROFILE_COOKIE_NAME)?.value;
  const profileId = verifySessionToken(rawToken);
  if (!profileId) return null;
  return getRawProfileById(profileId);
}

export function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((s) => s[0]?.toUpperCase() || "")
      .join("")
      .slice(0, 2) || "IK"
  );
}
