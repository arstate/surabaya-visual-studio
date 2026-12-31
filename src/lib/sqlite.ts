import "server-only";

export {
  createSavedCollection,
  deleteCustomIgAccount,
  deleteSavedCollection,
  deleteSavedReference,
  listCustomIgAccounts,
  listSavedCollections,
  listSavedReferences,
  saveReferenceItem,
  upsertCustomIgAccount,
  type CustomIgAccount,
  type SavedCollection,
  type SavedReferenceItem,
  type SavedSlideItem,
} from "./db/saved-refs";

export {
  getMonthSyncStatuses,
  getPostByCodeFromSqlite,
  readFeedFromSqlite,
  readRadarFromSqlite,
  saveFeedToSqlite,
  saveRadarToSqlite,
  upsertMonthPostsToSqlite,
  upsertSinglePostToSqlite,
  type SqliteFeedMeta,
} from "./db/feed-radar";

export {
  ensureSeedProfiles,
  getOrCreateAppSecret,
  getPublicProfileById,
  getRawProfileById,
  getRawProfileByUsername,
  insertProfile,
  listProfiles,
  updateProfileRow,
  type RawProfileRow,
} from "./db/profiles";

export {
  AI_COMPACT_KEEP_TOKENS,
  AI_COMPACT_TRIGGER_TOKENS,
  AI_CONTEXT_WINDOW_TOKENS,
  splitForCompaction,
  appendAiMessage,
  createAiSession,
  deleteAiSession,
  estimateTokens,
  getAiAttachmentOwner,
  getAiSessionDetail,
  getAiSessionRaw,
  listAiSessions,
  registerAiAttachmentOwner,
  renameAiSession,
  setAiSessionActiveProject,
  searchAiMessagesByProfile,
  truncateAiMessagesFrom,
  updateAiSessionContext,
} from "./db/ai-chat";

export {
  DEFAULT_LOCAL_MCP_PERMISSIONS,
  deleteClientMcpAgentForProfile,
  getClientMcpAgentByIdForProfile,
  getClientMcpAgentByTokenHash,
  insertClientMcpAgent,
  listClientMcpAgentsByProfile,
  toPublicAgent,
  updateClientMcpAgentHeartbeat,
  updateClientMcpAgentMeta,
  type ClientMcpAgentRow,
  type LocalMcpPermissions,
  type LocalMcpServerMeta,
  type LocalMcpToolMeta,
  type PublicClientMcpAgent,
} from "./db/client-mcp";

export {
  appendStoryboardNonPdfScenes,
  clearStoryboardNonPdfScenes,
  deleteMoodboardItem,
  deleteProjectBoard,
  deleteStoryboardScene,
  getMoodboardItemById,
  getStoryboardSceneById,
  insertMoodboardItem,
  insertStoryboardScene,
  listAllProjectBoards,
  listMoodboardItems,
  listStoryboardScenes,
  MAX_SAFE_DURATION_SEC,
  moveStoryboardScene,
  replaceStoryboardNonPdfScenes,
  updateMoodboardItem,
  updateStoryboardScene,
} from "./db/boards";
