import "server-only";
import type { AiContentPart } from "@/lib/ai";
import type {
  ChatTraceNode,
  PublicUserProfile,
  StudioModule,
  StudioUiCommand,
} from "@/types/studio";

export interface AiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolExecResult {
  result: unknown;
  traceNode: ChatTraceNode;
  attachImages?: Array<{ label: string; part: AiContentPart }>;
  suggestedAction?: {
    type: StudioUiCommand["action"];
    target?: StudioModule;
    payload?: string;
    label: string;
  };
  pendingQuestions?: import("@/types/studio").ChatQuestionItem[];
  fetchedNewFeed?: boolean;
}


export interface AiToolExecOptions {
  allowUiPush?: boolean;
  canSyncMeta?: boolean;
  profileId?: string;
  activeProfile?: PublicUserProfile;
  activeProjectId?: string;
  sessionId?: string;
  signal?: AbortSignal;
  onWaitingApproval?: (label: string) => void;
}
