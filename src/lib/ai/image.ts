import "server-only";
import { buildHeaders, resolveAiProviders } from "./providers";

export const IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-nano-banana-2.1",
  "gemini-3.1-flash-image",
  "gemini-nano-banana-3",
  "gemini-2.5-flash-image",
  "gemini-3-pro-image",
] as const;

export type LocalImageModelId = (typeof IMAGE_MODELS)[number];
export type LocalImageModelOption = "auto" | LocalImageModelId;

export const IMAGE_MODEL_LABELS: Record<LocalImageModelId, string> = {
  "gemini-3.1-flash-lite-image": "Nano Banana 2 Lite (Cepat)",
  "gemini-nano-banana-2.1": "Nano Banana 2.1",
  "gemini-3.1-flash-image": "Nano Banana 2",
  "gemini-nano-banana-3": "Nano Banana 3",
  "gemini-2.5-flash-image": "Nano Banana 2.5",
  "gemini-3-pro-image": "Nano Banana Pro",
};

const imageModelCooldown = new Map<string, number>();
let imageModelCursor = 0;

function isRetryableImageError(status: number, bodyText: string): boolean {
  if (status === 429 || status === 408 || status === 409 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /rate.?limit|quota|limit|exhausted|overloaded|unavailable|resource_exhausted|too many/i.test(bodyText);
}

function sizeForAspect(aspect?: "4:5" | "9:16" | "1:1" | "16:9"): string {
  if (aspect === "9:16") return "768x1344";
  if (aspect === "16:9") return "1344x768";
  if (aspect === "1:1") return "1024x1024";
  return "1024x1280";
}

function sniffMimeFromBuffer(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function generateLocalAiImage(options: {
  prompt: string;
  model?: LocalImageModelOption;
  aspect?: "4:5" | "9:16" | "1:1" | "16:9";
  signal?: AbortSignal;
}): Promise<{
  buffer: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
  model: string;
  rotatedFrom: string[];
}> {
  const providers = await resolveAiProviders();
  const localProvider = providers.find((p) => p.kind === "local");
  if (!localProvider) {
    throw new Error("Provider AI lokal (aistudio2api) belum aktif atau PROXY_API_KEY tidak ditemukan.");
  }

  const now = Date.now();
  const requested = options.model && options.model !== "auto" ? options.model : null;
  const baseOrder: LocalImageModelId[] = requested
    ? [requested, ...IMAGE_MODELS.filter((m) => m !== requested)]
    : IMAGE_MODELS.map((_, i) => IMAGE_MODELS[(imageModelCursor + i) % IMAGE_MODELS.length]);

  // Prefer models not on temporary rate-limit cooldown, keep cooled ones at the end as last resort
  const activeOrder = [
    ...baseOrder.filter((m) => (imageModelCooldown.get(m) ?? 0) <= now),
    ...baseOrder.filter((m) => (imageModelCooldown.get(m) ?? 0) > now),
  ];

  const rotatedFrom: string[] = [];
  const errors: string[] = [];
  const size = sizeForAspect(options.aspect);

  for (const modelId of activeOrder) {
    if (options.signal?.aborted) {
      throw new Error("Proses pembuatan gambar dibatalkan.");
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 75_000);
    const onOuterAbort = () => ctrl.abort();
    options.signal?.addEventListener("abort", onOuterAbort, { once: true });

    try {
      const res = await fetch(`${localProvider.baseUrl}/images/generations`, {
        method: "POST",
        headers: buildHeaders(localProvider),
        body: JSON.stringify({
          model: modelId,
          prompt: options.prompt.trim().slice(0, 2000),
          n: 1,
          size,
          response_format: "b64_json",
        }),
        signal: ctrl.signal,
        cache: "no-store",
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        const retryable = isRetryableImageError(res.status, errBody);
        errors.push(`${modelId}: HTTP ${res.status}`);
        if (retryable || activeOrder.length > 1) {
          // Put rate-limited/quota models on short cooldown so next requests rotate away immediately
          imageModelCooldown.set(modelId, Date.now() + (res.status === 429 ? 90_000 : 30_000));
          rotatedFrom.push(modelId);
          console.warn(`[ai:image] rotate away from ${modelId} (HTTP ${res.status})`);
          continue;
        }
        throw new Error(`Gagal membuat gambar (${modelId}): HTTP ${res.status}`);
      }

      const payload = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const item = payload?.data?.[0];
      let buf: Buffer | null = null;

      if (item?.b64_json) {
        buf = Buffer.from(item.b64_json, "base64");
      } else if (item?.url && item.url.startsWith("data:image/")) {
        const comma = item.url.indexOf(",");
        if (comma !== -1) buf = Buffer.from(item.url.slice(comma + 1), "base64");
      }

      if (!buf || buf.length < 128) {
        errors.push(`${modelId}: gambar kosong`);
        imageModelCooldown.set(modelId, Date.now() + 20_000);
        rotatedFrom.push(modelId);
        continue;
      }

      const mime = sniffMimeFromBuffer(buf);
      if (!mime) {
        errors.push(`${modelId}: format gambar tidak dikenali`);
        rotatedFrom.push(modelId);
        continue;
      }

      imageModelCooldown.delete(modelId);
      if (!requested) {
        const idx = IMAGE_MODELS.indexOf(modelId);
        if (idx !== -1) imageModelCursor = idx;
      }
      return { buffer: buf, mime, model: modelId, rotatedFrom };
    } catch (err) {
      if (options.signal?.aborted) {
        throw new Error("Proses pembuatan gambar dibatalkan.");
      }
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${modelId}: ${msg}`);
      imageModelCooldown.set(modelId, Date.now() + 20_000);
      rotatedFrom.push(modelId);
      console.warn(`[ai:image] rotate after error on ${modelId}:`, msg);
      continue;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onOuterAbort);
    }
  }

  throw new Error(
    `Semua model gambar sedang limit atau gagal merespons (${errors.slice(0, 3).join(" | ")}).`,
  );
}
