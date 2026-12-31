import "server-only";

export {
  decodeHtmlEntities,
  isPrivateOrReservedIp,
  isBlockedHostname,
  isPinterestHostname,
  sanitizeUntrustedText,
  type SafeFetchResult,
  type WebPageSummary,
} from "./safe-fetch/guards";

export {
  safeFetchBytes,
  detectAllowedVisionMime,
  isAllowedVisionMediaUrl,
  safeFetchPublicImageDataUrl,
  safeFetchMediaDataUrl,
} from "./safe-fetch/media";

export {
  safeFetchIgEmbed,
  safeBrowserIgProfile,
  type SafeIgEmbedResult,
  type SafeWebSearchResult,
  type SafeIgProfileResult,
} from "./safe-fetch/instagram";

export {
  safeWebSearchGeneral,
  safeWebSearchDdg,
  safeFetchWebPage,
} from "./safe-fetch/web";
