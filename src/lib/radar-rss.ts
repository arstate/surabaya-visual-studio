import "server-only";
import { createHash } from "node:crypto";
import { SEED_RADAR_ISSUES } from "@/data/seed";
import { readRadarFromSqlite, saveRadarToSqlite } from "@/lib/sqlite";
import type { RadarIssue } from "@/types/studio";

const RADAR_CACHE_TTL_MS = 3 * 60 * 60 * 1000;
const POLITICAL_RE =
  /\b(pilkada|pemilu|paslon|partai|parpol|kampanye|caleg|koalisi|dprd|dpr|oposisi|capres|cawapres|deklarasi|dukung calon|unjuk rasa|demo|politik)\b/i;

function decodeXml(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyCategory(text: string): {
  category: RadarIssue["category"];
  neutrality: RadarIssue["neutrality"];
} {
  if (POLITICAL_RE.test(text)) {
    return { category: "Politik", neutrality: "disaring" };
  }
  if (/\b(lalu lintas|dishub|macet|rekayasa|jalan|tol|bus|feeder|parkir|kereta|transportasi|kendaraan)\b/i.test(text)) {
    return { category: "Lalu Lintas", neutrality: "aman" };
  }
  if (/\b(hujan|banjir|genangan|cuaca|bmkg|bpbd|112|darurat|angin|rob|kebakaran|longsor)\b/i.test(text)) {
    return { category: "Cuaca & 112", neutrality: "aman" };
  }
  if (/\b(ktp|nik|akta|kk|dispenduk|adminduk|dukcapil|kia|ikd|pelayanan)\b/i.test(text)) {
    return { category: "Adminduk", neutrality: "aman" };
  }
  return { category: "Agenda Kota", neutrality: "aman" };
}

function parseRssItems(xml: string, defaultSource: string, onlySurabaya = false): RadarIssue[] {
  const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const out: RadarIssue[] = [];
  for (const m of blocks) {
    const b = m[1];
    let title = decodeXml((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
    const link = decodeXml((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "");
    const pubRaw = decodeXml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "");
    const srcTag = decodeXml((b.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || "");
    const desc = decodeXml((b.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "");

    if (!title) continue;
    // Google News appends " - Publisher Name" to titles
    let source = srcTag || defaultSource;
    if (srcTag && title.endsWith(` - ${srcTag}`)) {
      title = title.slice(0, -` - ${srcTag}`.length).trim();
    }
    if (onlySurabaya && !/\b(surabaya|suroboyo|pemkot)\b/i.test(`${title} ${desc}`)) {
      continue;
    }

    const parsedDate = pubRaw ? new Date(pubRaw) : null;
    const isoDate =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);

    const { category, neutrality } = classifyCategory(`${title} ${desc}`);
    const id = `rss-${createHash("sha1").update(title.toLowerCase()).digest("hex").slice(0, 10)}`;
    const summary =
      neutrality === "disaring"
        ? "Disaring otomatis oleh pagar netralitas ASN. Tidak direkomendasikan untuk konten resmi @surabaya."
        : desc && desc.toLowerCase() !== title.toLowerCase() && !desc.includes(title.slice(0, 28))
          ? desc.slice(0, 150)
          : `Sumber: ${source}. Klik Sumber untuk membaca berita lengkap.`;

    out.push({
      id,
      date: isoDate,
      title,
      source,
      category,
      neutrality,
      summary,
      link: /^https?:\/\//i.test(link) ? link : "",
    });
  }
  return out;
}

async function fetchXml(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SurabayaVisualStudio/1.0)" },
      cache: "no-store",
    });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

function dedupeAndPick(items: RadarIssue[], maxItems = 8): RadarIssue[] {
  const seen = new Set<string>();
  const unique: RadarIssue[] = [];
  for (const item of items.sort((a, b) => b.date.localeCompare(a.date))) {
    const key = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 44);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  const safe = unique.filter((i) => i.neutrality === "aman").slice(0, maxItems - 2);
  const filtered = unique.filter((i) => i.neutrality === "disaring").slice(0, 2);
  const picked = [...safe, ...filtered];
  if (picked.length < maxItems) {
    for (const i of unique) {
      if (picked.some((p) => p.id === i.id)) continue;
      picked.push(i);
      if (picked.length >= maxItems) break;
    }
  }
  return picked.sort((a, b) => b.date.localeCompare(a.date));
}

export interface RadarPayload {
  ok: boolean;
  source: "live" | "cache" | "seed";
  fetchedAt: string;
  query?: string;
  issues: RadarIssue[];
}

export async function fetchRadarIssues(options?: {
  forceRefresh?: boolean;
  query?: string;
}): Promise<RadarPayload> {
  const q = (options?.query || "").trim();

  // Live ad-hoc search hits Google News RSS directly without overwriting default feed
  if (q) {
    const gUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
      `${q} Surabaya when:14d`,
    )}&hl=id&gl=ID&ceid=ID:id`;
    const xml = await fetchXml(gUrl);
    const items = dedupeAndPick(parseRssItems(xml, "Google News"), 8);
    return {
      ok: true,
      source: items.length > 0 ? "live" : "seed",
      fetchedAt: new Date().toISOString(),
      query: q,
      issues: items.length > 0 ? items : [],
    };
  }

  if (!options?.forceRefresh) {
    const cached = readRadarFromSqlite();
    if (cached.fetchedAt && cached.issues.length > 0) {
      const age = Date.now() - new Date(cached.fetchedAt).getTime();
      if (age < RADAR_CACHE_TTL_MS) {
        return {
          ok: true,
          source: "cache",
          fetchedAt: cached.fetchedAt,
          issues: cached.issues,
        };
      }
    }
  }

  const gNewsUrl =
    "https://news.google.com/rss/search?q=%22Pemkot+Surabaya%22+OR+%22Dishub+Surabaya%22+OR+%22BPBD+Surabaya%22+OR+%22Dispendukcapil+Surabaya%22+when:7d&hl=id&gl=ID&ceid=ID:id";
  const ssUrl = "https://www.suarasurabaya.net/feed/";
  const antaraUrl = "https://jatim.antaranews.com/rss/terkini.xml";

  const [gXml, ssXml, antaraXml] = await Promise.all([
    fetchXml(gNewsUrl),
    fetchXml(ssUrl),
    fetchXml(antaraUrl),
  ]);

  const combined = [
    ...parseRssItems(gXml, "Google News", false),
    ...parseRssItems(ssXml, "Suara Surabaya", true),
    ...parseRssItems(antaraXml, "ANTARA Jatim", true),
  ];

  const picked = dedupeAndPick(combined, 8);
  if (picked.length > 0) {
    const fetchedAt = new Date().toISOString();
    saveRadarToSqlite(picked, fetchedAt);
    return {
      ok: true,
      source: "live",
      fetchedAt,
      issues: picked,
    };
  }

  const stale = readRadarFromSqlite();
  if (stale.issues.length > 0) {
    return {
      ok: true,
      source: "cache",
      fetchedAt: stale.fetchedAt || new Date().toISOString(),
      issues: stale.issues,
    };
  }

  return {
    ok: true,
    source: "seed",
    fetchedAt: new Date().toISOString(),
    issues: SEED_RADAR_ISSUES,
  };
}
