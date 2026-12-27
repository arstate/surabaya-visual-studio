import "server-only";
import { fetchRadarIssues } from "@/lib/radar-rss";
import { fetchSurabayaAllFeeds, fetchSurabayaMonth } from "@/lib/meta-ig";
import { fetchIgReferencePosts, type IgRefTopicCategory } from "@/lib/ig-references";
import { listSavedCollections, listSavedReferences } from "@/lib/sqlite";
import { buildLocalBrief, buildLocalIdeaTest } from "@/lib/heuristics";
import { readStore } from "@/lib/store";
import { ALLOWED_MODULES, pushUiCommand } from "@/lib/ui-control";
import type { ArchivePost, ChatTraceNode, ContentCategory, SlideFormat, StudioModule, StudioUiCommand } from "@/types/studio";

export interface AiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const AI_TOOL_DEFINITIONS: AiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Cari berita, kebijakan, atau informasi terkini seputar Surabaya dari web/RSS (Google News ID, Suara Surabaya, ANTARA Jatim).",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci pencarian berita/informasi." },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_radar_issues",
      description:
        "Ambil isu terkini Surabaya dari Radar Isu lokal (sudah difilter pagar netralitas ASN).",
      parameters: {
        type: "object",
        properties: {
          forceRefresh: { type: "boolean", description: "true untuk menarik ulang RSS terbaru." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_posts",
      description:
        "Cari postingan @surabaya dari database lokal berdasarkan kata kunci, shortcode/link IG, tipe media (all/reel/feed/carousel/photo), atau bulan (YYYY-MM).",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci judul/caption atau kode/link Instagram." },
          mediaType: {
            type: "string",
            enum: ["all", "reel", "feed", "carousel", "photo"],
            description: "Filter jenis unggahan. 'feed' mencakup photo + carousel.",
          },
          month: { type: "string", description: "Opsional format YYYY-MM, misalnya 2026-12." },
          sortBy: {
            type: "string",
            enum: ["newest", "likes", "comments", "interaction"],
            description: "Urutan hasil.",
          },
          limit: { type: "number", minimum: 1, maximum: 20, description: "Jumlah maksimal hasil (default 8)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_post_detail",
      description:
        "Ambil detail lengkap (judul, caption penuh, metrik suka/komentar/tayangan, tanggal, jenis, permalink) satu atau beberapa postingan @surabaya berdasarkan shortcode atau URL Instagram.",
      parameters: {
        type: "object",
        properties: {
          ref: { type: "string", description: "Shortcode (misal DhVdAibmWOF) atau URL Instagram lengkap." },
        },
        required: ["ref"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_feed_analytics",
      description:
        "Ambil ringkasan analitik performa @surabaya (total post, pengikut, rata-rata suka/komentar, format terbaik, tren bulanan, dan top post).",
      parameters: {
        type: "object",
        properties: {
          topLimit: { type: "number", minimum: 1, maximum: 10 },
          month: { type: "string", description: "Opsional filter bulan YYYY-MM." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "sync_meta_feed",
      description:
        "Tarik ulang postingan terbaru @surabaya dari Meta Graph API (read-only) atau tarik penuh satu bulan tertentu (YYYY-MM).",
      parameters: {
        type: "object",
        properties: {
          month: { type: "string", description: "Opsional YYYY-MM untuk menarik 1 bulan penuh." },
          limit: { type: "number", minimum: 20, maximum: 200 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_reviews",
      description: "Lihat daftar Proyek beserta status ACC/revisi, skor, PIC, dan komentar terbuka.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["all", "menunggu", "revisi", "acc"] },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_brief_preview",
      description: "Susun pratinjau brief 5 slide dan cek kepatuhan lokal/netralitas ASN.",
      parameters: {
        type: "object",
        properties: {
          rawText: { type: "string" },
          format: { type: "string", enum: ["4:5", "9:16"] },
          contentType: { type: "string", enum: ["A", "B", "C", "D", "E", "F", "G"] },
        },
        required: ["rawText"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "evaluate_content_idea",
      description: "Uji kelayakan ide konten terhadap arsip @surabaya dan aturan netralitas ASN.",
      parameters: {
        type: "object",
        properties: {
          idea: { type: "string" },
        },
        required: ["idea"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "navigate_view",
      description:
        "Siapkan aksi perpindahan halaman Surabaya Visual Studio atau buka/tutup modal pengaturan.",
      parameters: {
        type: "object",
        properties: {
          tab: { type: "string", enum: [...ALLOWED_MODULES, "settings"] },
          payload: { type: "string", description: "Opsional teks rilis jika menuju brief." },
        },
        required: ["tab"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_saved_references",
      description:
        "Baca daftar kelompok koleksi dan item referensi Instagram / Fresh Idea yang tersimpan di Radar & Ide.",
      parameters: {
        type: "object",
        properties: {
          collectionId: { type: "string", description: "Opsional ID kelompok koleksi tertentu." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_ig_trends",
      description:
        "Cari referensi konten Instagram yang sedang ramai dari berbagai akun publik Surabaya atau username tertentu.",
      parameters: {
        type: "object",
        properties: {
          username: { type: "string", description: "Opsional @username IG target." },
          query: { type: "string", description: "Kata kunci topik (mis: kota lama, kuliner, banjir)." },
          category: {
            type: "string",
            enum: ["semua", "kota", "wisata", "transportasi", "kuliner", "event", "edukasi"],
          },
        },
      },
    },
  },
];

export function extractIgShortcode(input: string): string | null {
  const s = (input || "").trim();
  const urlMatch = s.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/i);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9_-]{8,16}$/.test(s)) return s;
  return null;
}

export function extractAllIgShortcodes(text: string): string[] {
  const out = new Set<string>();
  const re = /instagram\.com\/(?:[^/\s]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,30})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || "")) !== null) {
    out.add(m[1]);
  }
  return Array.from(out);
}

function formatPostBrief(p: ArchivePost) {
  return {
    code: p.code,
    date: p.date,
    mediaType: p.mediaType,
    title: p.title,
    caption: p.caption.slice(0, 600),
    likes: p.likes,
    comments: p.comments,
    plays: p.plays,
    permalink: p.permalink,
    source: p.source,
  };
}

export interface ToolExecResult {
  result: unknown;
  traceNode: ChatTraceNode;
  suggestedAction?: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
    label: string;
  };
  fetchedNewFeed?: boolean;
}

export async function executeAiTool(
  name: string,
  args: Record<string, unknown>,
  options: { allowUiPush?: boolean; profileId?: string } = {},
): Promise<ToolExecResult> {
  const started = Date.now();
  try {
    switch (name) {
      case "web_search": {
        const query = String(args.query || "").trim();
        if (!query) throw new Error("Kata kunci pencarian kosong.");
        const res = await fetchRadarIssues({ query });
        const items = res.issues.slice(0, 6).map((it) => ({
          date: it.date,
          title: it.title,
          source: it.source,
          category: it.category,
          neutrality: it.neutrality,
          summary: it.summary,
          link: it.link,
        }));
        return {
          result: { ok: true, query, source: res.source, count: items.length, results: items },
          traceNode: {
            id: `tool-web-${Date.now()}`,
            type: "tool",
            label: `Cari web: "${query.slice(0, 32)}"`,
            detail: `${items.length} hasil berita`,
            lines: items.slice(0, 4).map((it) => `[${it.source}] ${it.title}`),
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "get_radar_issues": {
        const forceRefresh = Boolean(args.forceRefresh);
        const res = await fetchRadarIssues({ forceRefresh });
        const items = res.issues.slice(0, 8);
        return {
          result: { ok: true, source: res.source, fetchedAt: res.fetchedAt, count: items.length, issues: items },
          traceNode: {
            id: `tool-radar-${Date.now()}`,
            type: "tool",
            label: "Baca Radar Isu",
            detail: `${items.length} isu (${res.source})`,
            lines: items.slice(0, 4).map((it) => `[${it.category}] ${it.title}`),
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "search_posts": {
        const query = String(args.query || "").trim().toLowerCase();
        const mediaType = String(args.mediaType || "all").toLowerCase();
        const month = String(args.month || "").trim();
        const sortBy = String(args.sortBy || "newest").toLowerCase();
        const limit = Math.min(Math.max(Number(args.limit || 8), 1), 20);
        const codeHint = extractIgShortcode(query);

        const feed = await fetchSurabayaAllFeeds({ limit: 200 });
        let items = [...feed.posts];

        if (/^\d{4}-\d{2}$/.test(month)) {
          items = items.filter((p) => (p.date || "").startsWith(month));
        }
        if (mediaType === "reel") {
          items = items.filter((p) => p.mediaType === "reel");
        } else if (mediaType === "feed") {
          items = items.filter((p) => p.mediaType === "photo" || p.mediaType === "carousel");
        } else if (mediaType === "carousel" || mediaType === "photo") {
          items = items.filter((p) => p.mediaType === mediaType);
        }
        if (codeHint) {
          const exact = items.filter((p) => p.code.toLowerCase() === codeHint.toLowerCase());
          items = exact.length > 0 ? exact : items.filter((p) => p.permalink.toLowerCase().includes(codeHint.toLowerCase()));
        } else if (query) {
          const terms = query.split(/\s+/).filter((t) => t.length >= 2);
          items = items.filter((p) => {
            const hay = `${p.code} ${p.title} ${p.caption}`.toLowerCase();
            return terms.every((t) => hay.includes(t));
          });
        }

        if (sortBy === "likes") items.sort((a, b) => b.likes - a.likes);
        else if (sortBy === "comments") items.sort((a, b) => b.comments - a.comments);
        else if (sortBy === "interaction") items.sort((a, b) => b.likes + b.comments - (a.likes + a.comments));
        else items.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

        const picked = items.slice(0, limit).map(formatPostBrief);
        return {
          result: { ok: true, totalMatched: items.length, returned: picked.length, posts: picked },
          traceNode: {
            id: `tool-search-posts-${Date.now()}`,
            type: "tool",
            label: "Cari postingan @surabaya",
            detail: `${items.length} cocok · tampil ${picked.length}`,
            lines: picked.slice(0, 4).map((p) => `[${p.mediaType}] ${p.date} · ${p.title.slice(0, 56)}`),
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "get_post_detail": {
        const ref = String(args.ref || "").trim();
        const code = extractIgShortcode(ref) ?? ref;
        const feed = await fetchSurabayaAllFeeds({ limit: 200 });
        const hit = feed.posts.find(
          (p) =>
            p.code.toLowerCase() === code.toLowerCase() ||
            p.permalink.toLowerCase().includes(ref.toLowerCase()),
        );
        if (!hit) {
          return {
            result: {
              ok: false,
              error: `Postingan "${ref}" belum ditemukan di database lokal (${feed.posts.length} post). Coba sinkronkan feed atau periksa kembali tautan.`,
            },
            traceNode: {
              id: `tool-post-${Date.now()}`,
              type: "tool",
              label: "Ambil detail postingan",
              detail: `Tidak ditemukan: ${ref.slice(0, 28)}`,
              status: "error",
              durationMs: Date.now() - started,
            },
          };
        }
        return {
          result: { ok: true, post: { ...hit, caption: hit.caption.slice(0, 1200) } },
          traceNode: {
            id: `tool-post-${Date.now()}`,
            type: "tool",
            label: "Ambil detail postingan",
            detail: `${hit.code} · ${hit.mediaType}`,
            lines: [`${hit.title}`, `${hit.likes} suka · ${hit.comments} komentar`],
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "get_feed_analytics": {
        const topLimit = Math.min(Math.max(Number(args.topLimit || 5), 1), 10);
        const month = String(args.month || "").trim();
        const feed = await fetchSurabayaAllFeeds({ limit: 200 });
        let analytics = feed.analytics;
        if (/^\d{4}-\d{2}$/.test(month)) {
          const { computeFeedAnalytics } = await import("@/lib/meta-ig");
          const filtered = feed.posts.filter((p) => (p.date || "").startsWith(month));
          analytics = computeFeedAnalytics(filtered, feed.followers);
        }
        return {
          result: {
            ok: true,
            source: feed.source,
            month: month || "semua",
            followers: feed.followers,
            totalPosts: analytics.totalPosts,
            avgLikes: analytics.avgLikes,
            avgComments: analytics.avgComments,
            avgInteraction: analytics.avgInteraction,
            bestFormat: analytics.bestFormat,
            byFormat: analytics.byFormat,
            byDayOfWeek: analytics.byDayOfWeek,
            topPosts: analytics.topPosts.slice(0, topLimit).map(formatPostBrief),
          },
          traceNode: {
            id: `tool-analytics-${Date.now()}`,
            type: "tool",
            label: "Hitung analitik feed",
            detail: month ? `Bulan ${month} · ${analytics.totalPosts} post` : `${analytics.totalPosts} post`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "sync_meta_feed": {
        const month = String(args.month || "").trim();
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
          const res = await fetchSurabayaMonth({ month, force: true, maxPages: 3 });
          return {
            result: {
              ok: res.ok,
              month,
              fetchedCount: res.fetchedCount,
              monthTotal: res.monthTotal,
              complete: res.complete,
              warning: res.warning,
            },
            fetchedNewFeed: res.ok,
            suggestedAction: { type: "sync_feed", label: "Perbarui Tampilan Feed" },
            traceNode: {
              id: `tool-sync-${Date.now()}`,
              type: "tool",
              label: `Tarik feed bulan ${month}`,
              detail: `${res.monthTotal} post tersimpan`,
              lines: res.warning ? [res.warning] : [`${res.fetchedCount} unggahan baru/terperbarui`],
              status: res.ok ? "done" : "error",
              durationMs: Date.now() - started,
            },
          };
        }
        const limit = Math.min(Math.max(Number(args.limit || 200), 20), 200);
        const res = await fetchSurabayaAllFeeds({ forceRefresh: true, limit });
        return {
          result: {
            ok: res.ok,
            source: res.source,
            followers: res.followers,
            totalPosts: res.analytics.totalPosts,
            livePosts: res.analytics.livePostsCount,
            warning: res.warning,
          },
          fetchedNewFeed: res.ok,
          suggestedAction: { type: "sync_feed", label: "Perbarui Tampilan Feed" },
          traceNode: {
            id: `tool-sync-${Date.now()}`,
            type: "tool",
            label: "Sinkronkan feed @surabaya",
            detail: `${res.analytics.totalPosts} post (${res.source})`,
            lines: res.warning ? [res.warning] : [`Pengikut: ${res.followers.toLocaleString("id-ID")}`],
            status: res.ok ? "done" : "error",
            durationMs: Date.now() - started,
          },
        };
      }
      case "list_reviews": {
        const statusFilter = String(args.status || "all").toLowerCase();
        const store = await readStore();
        const projects = store.projects
          .filter((p) => statusFilter === "all" || p.status === statusFilter)
          .map((p) => ({
            id: p.id,
            code: p.code,
            title: p.title,
            format: p.format,
            status: p.status,
            score: p.score,
            pic: p.pic,
            opd: p.opd,
            dueDate: p.dueDate,
            openComments: p.comments.filter((c) => c.status === "terbuka").length,
          }));
        return {
          result: { ok: true, total: projects.length, projects },
          traceNode: {
            id: `tool-reviews-${Date.now()}`,
            type: "tool",
            label: "Cek Proyek",
            detail: `${projects.length} proyek`,
            lines: projects.slice(0, 4).map((p) => `${p.code} · ${p.title} [${p.status}]`),
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "generate_brief_preview": {
        const store = await readStore();
        const rawText = String(args.rawText || "").slice(0, 3000);
        const format: SlideFormat = args.format === "9:16" ? "9:16" : "4:5";
        const contentType = (["A", "B", "C", "D", "E", "F", "G"].includes(String(args.contentType))
          ? String(args.contentType)
          : "A") as ContentCategory;
        const brief = buildLocalBrief(rawText, format, contentType, store.settings.forbiddenWords);
        return {
          result: brief,
          suggestedAction: {
            type: "seed_brief",
            target: "brief",
            payload: rawText.slice(0, 600),
            label: "Buat Proyek Baru",
          },
          traceNode: {
            id: `tool-brief-${Date.now()}`,
            type: "tool",
            label: "Susun pratinjau brief",
            detail: `Skor ${brief.score}/100 · ${brief.overallStatus}`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "evaluate_content_idea": {
        const idea = String(args.idea || "").slice(0, 600);
        const feed = await fetchSurabayaAllFeeds({ limit: 200 });
        const evalRes = buildLocalIdeaTest(idea, feed.posts);
        return {
          result: evalRes,
          traceNode: {
            id: `tool-idea-${Date.now()}`,
            type: "tool",
            label: "Uji ide konten",
            detail: `${evalRes.score}/100 · ${evalRes.verdict}`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "navigate_view": {
        const tab = String(args.tab || "").trim();
        const payload = typeof args.payload === "string" ? args.payload.slice(0, 600) : undefined;
        if (tab === "settings") {
          if (options.allowUiPush) pushUiCommand({ action: "open_settings" }, options.profileId);
          return {
            result: { ok: true, action: "open_settings" },
            suggestedAction: { type: "open_settings", label: "Buka Pengaturan" },
            traceNode: {
              id: `tool-nav-${Date.now()}`,
              type: "action",
              label: "Siapkan buka Pengaturan",
              status: "done",
              durationMs: Date.now() - started,
            },
          };
        }
        if (!ALLOWED_MODULES.includes(tab as StudioModule)) {
          throw new Error(`Halaman tidak valid: ${tab}`);
        }
        const target = tab as StudioModule;
        const actionType: StudioUiCommand["action"] =
          target === "brief" && payload ? "seed_brief" : "navigate";
        if (options.allowUiPush) {
          pushUiCommand({ action: actionType, target, payload }, options.profileId);
        }
        const labels: Record<StudioModule, string> = {
          beranda: "Buka Beranda",
          performa: "Buka Performa Feed",
          brief: "Buat Proyek Baru",
          uji: "Buka Uji Draf",
          panduan: "Buka Panduan & Arsip",
          radar: "Buka Radar & Uji Ide",
          review: "Buka Proyek",
          chat: "Buka AI Chat",
          profil: "Buka Profil",
        };
        return {
          result: { ok: true, target, pushed: Boolean(options.allowUiPush) },
          suggestedAction: { type: actionType, target, payload, label: labels[target] },
          traceNode: {
            id: `tool-nav-${Date.now()}`,
            type: "action",
            label: labels[target],
            detail: options.allowUiPush ? "Perintah dikirim" : "Tautan disiapkan",
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "get_saved_references": {
        const colId = typeof args.collectionId === "string" ? args.collectionId.trim() : undefined;
        const collections = listSavedCollections();
        const items = listSavedReferences(colId).slice(0, 15).map((i) => ({
          id: i.id,
          collectionName: i.collectionName,
          kind: i.kind,
          title: i.title,
          sourceAccount: i.sourceAccount,
          mediaType: i.mediaType,
          caption: i.caption.slice(0, 1200),
          slidesCount: Array.isArray(i.slides) ? i.slides.length : 0,
          idea: i.ideaJson ? i.ideaJson.slice(0, 600) : undefined,
          permalink: i.permalink,
          likes: i.likes,
          comments: i.comments,
        }));
        return {
          result: { ok: true, collections, totalItems: items.length, items },
          traceNode: {
            id: `tool-saved-${Date.now()}`,
            type: "data",
            label: "Baca Koleksi Tersimpan",
            detail: `${items.length} item dari ${collections.length} kelompok`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      case "search_ig_trends": {
        const username = typeof args.username === "string" ? args.username : "";
        const query = typeof args.query === "string" ? args.query : "";
        const category = (typeof args.category === "string" ? args.category : "semua") as IgRefTopicCategory;
        const data = await fetchIgReferencePosts({ username, query, category, sort: "trending" });
        const picked = data.posts.slice(0, 8).map((p) => ({
          account: p.accountLabel,
          mediaType: p.mediaType,
          date: p.date,
          title: p.title,
          likes: p.likes,
          comments: p.comments,
          permalink: p.permalink,
          caption: p.caption.slice(0, 260),
        }));
        return {
          result: { ok: data.ok, source: data.source, total: picked.length, posts: picked },
          traceNode: {
            id: `tool-ig-trends-${Date.now()}`,
            type: "tool",
            label: "Cari Tren Akun IG Lain",
            detail: `${picked.length} referensi (${data.source})`,
            status: "done",
            durationMs: Date.now() - started,
          },
        };
      }
      default:
        throw new Error(`Tool tidak dikenal: ${name}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menjalankan tool.";
    return {
      result: { ok: false, error: msg },
      traceNode: {
        id: `tool-err-${name}-${Date.now()}`,
        type: "tool",
        label: `Tool ${name} gagal`,
        detail: msg.slice(0, 80),
        status: "error",
        durationMs: Date.now() - started,
      },
    };
  }
}
