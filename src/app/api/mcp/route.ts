import { getActiveProfile, isPrivilegedRole } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchSurabayaAllFeeds } from "@/lib/meta-ig";
import { buildLocalBrief, buildLocalIdeaTest } from "@/lib/heuristics";
import { readStore } from "@/lib/store";
import { ALLOWED_MODULES, pushUiCommand } from "@/lib/ui-control";
import type { ContentCategory, SlideFormat, StudioModule } from "@/types/studio";

export const dynamic = "force-dynamic";

const SERVER_INFO = {
  name: "surabaya-visual-studio-mcp",
  version: "1.0.0",
};

const TOOLS = [
  {
    name: "navigate_view",
    description:
      "Pindahkan tampilan halaman Surabaya Visual Studio di browser user secara langsung.",
    inputSchema: {
      type: "object",
      properties: {
        tab: {
          type: "string",
          enum: ALLOWED_MODULES,
          description: "Nama halaman tujuan.",
        },
      },
      required: ["tab"],
    },
  },
  {
    name: "control_settings_modal",
    description: "Buka atau tutup modal Pengaturan di aplikasi.",
    inputSchema: {
      type: "object",
      properties: {
        open: { type: "boolean", description: "true untuk buka, false untuk tutup." },
      },
      required: ["open"],
    },
  },
  {
    name: "open_brief_with_text",
    description: "Buka modal Proyek baru sekaligus mengisi catatan brief awal.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Teks rilis pers atau ide konten." },
      },
      required: ["text"],
    },
  },
  {
    name: "sync_meta_feed",
    description:
      "Tarik ulang data feed @surabaya via Meta Graph API (read-only business_discovery, maks 200 post) dan picu refresh di UI.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", minimum: 20, maximum: 200, default: 200 },
        refresh: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "get_feed_analytics",
    description:
      "Ambil ringkasan analitik performa feed @surabaya (total post, rata-rata suka/komentar, format terbaik, tren bulanan, dan top post).",
    inputSchema: {
      type: "object",
      properties: {
        topLimit: { type: "number", minimum: 1, maximum: 20, default: 5 },
      },
    },
  },
  {
    name: "list_reviews",
    description: "Lihat daftar Proyek beserta status ACC/revisi dan skor.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "generate_brief_preview",
    description: "Susun pratinjau brief 5 slide dan cek kepatuhan lokal tanpa mengubah UI.",
    inputSchema: {
      type: "object",
      properties: {
        rawText: { type: "string" },
        format: { type: "string", enum: ["4:5", "9:16"], default: "4:5" },
        contentType: { type: "string", enum: ["A", "B", "C", "D", "E", "F", "G"], default: "A" },
      },
      required: ["rawText"],
    },
  },
  {
    name: "evaluate_content_idea",
    description: "Uji kelayakan ide konten terhadap arsip @surabaya dan aturan netralitas ASN.",
    inputSchema: {
      type: "object",
      properties: {
        idea: { type: "string" },
      },
      required: ["idea"],
    },
  },
];

const jsonRpcSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.record(z.unknown()).optional(),
});

async function callTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case "navigate_view": {
      const tab = String(args.tab || "") as StudioModule;
      if (!ALLOWED_MODULES.includes(tab)) {
        throw new Error(`Tab tidak dikenal: ${tab}`);
      }
      const cmd = pushUiCommand({ action: "navigate", target: tab });
      return { ok: true, navigatedTo: tab, commandId: cmd.id };
    }
    case "control_settings_modal": {
      const open = Boolean(args.open);
      const cmd = pushUiCommand({ action: open ? "open_settings" : "close_settings" });
      return { ok: true, settingsOpen: open, commandId: cmd.id };
    }
    case "open_brief_with_text": {
      const text = String(args.text || "").slice(0, 1200);
      const cmd = pushUiCommand({ action: "seed_brief", target: "brief", payload: text });
      return { ok: true, target: "brief", commandId: cmd.id };
    }
    case "sync_meta_feed": {
      const activeProfile = await getActiveProfile();
      if (!activeProfile || !isPrivilegedRole(activeProfile.role)) {
        throw new Error("Sinkronisasi Meta Feed hanya untuk Admin IKP atau Reviewer / Atasan.");
      }
      const limit = Math.min(Math.max(Number(args.limit || 200), 20), 200);
      const refresh = args.refresh !== false;
      const data = await fetchSurabayaAllFeeds({ forceRefresh: refresh, limit });
      pushUiCommand({ action: "sync_feed" });
      return {
        ok: true,
        source: data.source,
        followers: data.followers,
        totalPosts: data.analytics.totalPosts,
        livePosts: data.analytics.livePostsCount,
        hasMore: data.hasMore,
        fetchedAt: data.fetchedAt,
      };
    }
    case "get_feed_analytics": {
      const topLimit = Math.min(Math.max(Number(args.topLimit || 5), 1), 20);
      const data = await fetchSurabayaAllFeeds({ limit: 200 });
      return {
        account: data.account,
        source: data.source,
        followers: data.followers,
        mediaCount: data.mediaCount,
        fetchedAt: data.fetchedAt,
        analytics: {
          ...data.analytics,
          topPosts: data.analytics.topPosts.slice(0, topLimit).map((p) => ({
            code: p.code,
            date: p.date,
            mediaType: p.mediaType,
            title: p.title,
            likes: p.likes,
            comments: p.comments,
            permalink: p.permalink,
          })),
        },
      };
    }
    case "list_reviews": {
      const store = await readStore();
      return {
        total: store.projects.length,
        projects: store.projects.map((p) => ({
          id: p.id,
          code: p.code,
          title: p.title,
          format: p.format,
          status: p.status,
          score: p.score,
          pic: p.pic,
          opd: p.opd,
          openComments: p.comments.filter((c) => c.status === "terbuka").length,
        })),
      };
    }
    case "generate_brief_preview": {
      const store = await readStore();
      const rawText = String(args.rawText || "").slice(0, 3000);
      const format: SlideFormat = args.format === "9:16" ? "9:16" : "4:5";
      const contentType = (["A", "B", "C", "D", "E", "F", "G"].includes(String(args.contentType))
        ? String(args.contentType)
        : "A") as ContentCategory;
      return buildLocalBrief(rawText, format, contentType, store.settings.forbiddenWords);
    }
    case "evaluate_content_idea": {
      const idea = String(args.idea || "").slice(0, 600);
      const feed = await fetchSurabayaAllFeeds({ limit: 200 });
      return buildLocalIdeaTest(idea, feed.posts);
    }
    default:
      throw new Error(`Tool tidak ditemukan: ${name}`);
  }
}

export async function GET() {
  const activeProfile = await getActiveProfile();
  if (!activeProfile) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    server: SERVER_INFO,
    protocol: "MCP JSON-RPC 2.0 over HTTP POST",
    endpoint: "http://127.0.0.1:3000/api/mcp",
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(req: Request) {
  const mcpToken = process.env.SVS_MCP_TOKEN?.trim();
  if (mcpToken) {
    const authHeader = req.headers.get("authorization") || "";
    if (authHeader !== `Bearer ${mcpToken}`) {
      return NextResponse.json(
        { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } },
        { status: 401 },
      );
    }
  } else {
    const activeProfile = await getActiveProfile();
    if (!activeProfile) {
      return NextResponse.json(
        { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } },
        { status: 401 },
      );
    }
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } },
      { status: 400 },
    );
  }

  const parsed = jsonRpcSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } },
      { status: 400 },
    );
  }

  const { id = null, method, params = {} } = parsed.data;

  try {
    if (method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
    }

    if (method === "notifications/initialized") {
      return new NextResponse(null, { status: 204 });
    }

    if (method === "ping") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
    }

    if (method === "tools/list") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { tools: TOOLS },
      });
    }

    if (method === "tools/call") {
      const toolName = String(params.name || "");
      const toolArgs = (params.arguments && typeof params.arguments === "object"
        ? params.arguments
        : {}) as Record<string, unknown>;
      const data = await callTool(toolName, toolArgs);
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          isError: false,
        },
      });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Tool execution failed";
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: msg }],
        isError: true,
      },
    });
  }
}
