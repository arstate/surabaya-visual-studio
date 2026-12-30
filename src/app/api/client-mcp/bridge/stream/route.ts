import {
  subscribeAgentStream,
  verifyAgentByBearerHeader,
  type LocalMcpBridgeEvent,
} from "@/lib/client-mcp";
import { updateClientMcpAgentHeartbeat } from "@/lib/sqlite";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const agent = verifyAgentByBearerHeader(req.headers.get("authorization"));
  if (!agent) {
    return new Response(JSON.stringify({ ok: false, error: "Token pairing tidak valid." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (ev: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      send("ready", {
        agentId: agent.id,
        label: agent.label,
        permissions: agent.permissions,
        ts: new Date().toISOString(),
      });

      unsubscribe = subscribeAgentStream(agent.id, (ev: LocalMcpBridgeEvent) => {
        send(ev.type, ev);
        if (ev.type === "disconnect") {
          cleanup();
        }
      });

      heartbeatTimer = setInterval(() => {
        if (closed) return;
        updateClientMcpAgentHeartbeat(agent.id, { status: "online" });
        send("ping", { ts: new Date().toISOString() });
      }, 15_000);

      req.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      closed = true;
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
