import "server-only";

export {
  AI_COMPACT_KEEP_TOKENS,
  AI_DEFAULT_MAX_ROUNDS,
  AI_MAX_OUTPUT_TOKENS,
  AI_MAX_OUTPUT_TOKENS_CAP,
  AI_MAX_PARALLEL_TOOL_CALLS,
  AI_MAX_ROUNDS_CAP,
  AI_OVERALL_REQUEST_DEADLINE_MS,
  AI_TOOL_OUTPUT_CHAR_LIMIT,
  MODEL_CONTEXT_LIMITS,
  MODEL_THINKING_LEVELS,
  type AiChatMessage,
  type AiContentPart,
  type AiProviderConfig,
  type AiProviderKind,
  type AiStreamEvent,
  type AiTaskTier,
  type AiThinkingLevel,
  type AiToolCall,
  type AiToolDef,
  type LocalAiModelId,
  type LocalAiModelOption,
} from "./ai/config";

export {
  resolveAiProviders,
  resolveAiProvider,
  checkAiHealth,
  listAiModelCapabilities,
} from "./ai/providers";

export {
  serializeToolOutput,
  type AiToolCallResult,
} from "./ai/stream-helpers";

export {
  streamLocalAiWithTools,
  askLocalAiWithTools,
} from "./ai/tool-loop";

export {
  askLocalAiText,
  askLocalAiJson,
} from "./ai/text-json";

export {
  IMAGE_MODELS,
  IMAGE_MODEL_LABELS,
  generateLocalAiImage,
  type LocalImageModelId,
  type LocalImageModelOption,
} from "./ai/image";
