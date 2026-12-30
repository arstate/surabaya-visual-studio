import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const ALLOWED_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const EXTRA_ALLOWED_HOSTS = new Set(
  (process.env.SVS_TUNNEL_HOST || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);
const ALLOW_ANY_TRYCLOUDFLARE = process.env.SVS_ALLOW_ANY_TRYCLOUDFLARE === "1";

function isAllowedHost(hostname: string): boolean {
  if (!hostname) return false;
  if (ALLOWED_HOSTS.has(hostname)) return true;
  if (EXTRA_ALLOWED_HOSTS.has(hostname)) return true;
  if (ALLOW_ANY_TRYCLOUDFLARE && hostname.endsWith(".trycloudflare.com")) return true;
  return false;
}

function extractHostname(rawHost: string): string {
  const h = rawHost.trim().toLowerCase();
  if (!h) return "";
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end > 1 ? h.slice(1, end) : "";
  }
  return h.split(":")[0] ?? "";
}

// ponytail: local-only dev studio guardrail — allow localhost + explicit/quick trycloudflare host, block public MCP/UI-control mutations.
export function middleware(req: NextRequest) {
  const hostname = extractHostname(req.headers.get("host") || "");
  if (!isAllowedHost(hostname)) {
    return new NextResponse("Hanya untuk akses lokal.", { status: 403 });
  }

  const isLocal = ALLOWED_HOSTS.has(hostname);
  // Protect server-side MCP & remote UI control from public tunnel access.
  // Client-side /api/client-mcp/bridge/* stays tunnel-accessible and strictly enforces Bearer pairing token SHA-256 auth.
  if (
    !isLocal &&
    (req.nextUrl.pathname.startsWith("/api/mcp") ||
      req.nextUrl.pathname.startsWith("/api/ui-control"))
  ) {
    return new NextResponse("Endpoint kontrol hanya untuk akses lokal.", { status: 403 });
  }

  const isClientMcpBridge =
    req.nextUrl.pathname.startsWith("/api/client-mcp/bridge/") ||
    req.nextUrl.pathname === "/api/client-mcp/agent-script" ||
    req.nextUrl.pathname === "/api/client-mcp/figma-plugin" ||
    req.nextUrl.pathname === "/api/client-mcp/bootstrap";

  if (!isClientMcpBridge && req.nextUrl.pathname.startsWith("/api/") && req.method !== "GET" && req.method !== "HEAD") {
    const origin = req.headers.get("origin");
    const fetchSite = (req.headers.get("sec-fetch-site") || "").toLowerCase();
    if (fetchSite === "cross-site") {
      return new NextResponse("Permintaan lintas situs ditolak.", { status: 403 });
    }
    if (origin) {
      try {
        const originHost = extractHostname(new URL(origin).host);
        // When wildcard trycloudflare is enabled, require exact match against this request's Host
        const allowed =
          ALLOWED_HOSTS.has(originHost) ||
          EXTRA_ALLOWED_HOSTS.has(originHost) ||
          (ALLOW_ANY_TRYCLOUDFLARE && originHost === hostname);
        if (!allowed) {
          return new NextResponse("Asal permintaan tidak diizinkan.", { status: 403 });
        }
      } catch {
        return new NextResponse("Header Origin tidak valid.", { status: 403 });
      }
    }
    if (!isLocal && !origin && !req.headers.get("referer") && req.headers.get("cookie")?.includes("svs_session=")) {
      return new NextResponse("Header Origin wajib untuk mutasi sesi jarak jauh.", { status: 403 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/review/:path*", "/api/:path*"],
};
