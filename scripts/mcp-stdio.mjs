#!/usr/bin/env node
/**
 * Thin stdio MCP bridge for Surabaya Visual Studio.
 * Forwards MCP JSON-RPC 2.0 messages to http://127.0.0.1:3000/api/mcp
 * Usage in OpenCode / Claude / Antigravity MCP config:
 *   command: "node"
 *   args: ["/path/to/surabaya-visual-studio/scripts/mcp-stdio.mjs"]
 */
const ENDPOINT = process.env.SVS_MCP_URL || "http://127.0.0.1:3000/api/mcp";
let buffer = "";

async function forward(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } }) + "\n",
    );
    return;
  }

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (res.status === 204 || req.id === undefined) return;
    const text = await res.text();
    if (text.trim()) {
      process.stdout.write(text.trim() + "\n");
    }
  } catch (err) {
    if (req.id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: req.id,
          error: {
            code: -32000,
            message: `Tidak bisa terhubung ke ${ENDPOINT}: ${err instanceof Error ? err.message : String(err)}`,
          },
        }) + "\n",
      );
    }
  }
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop() || "";
  for (const line of lines) {
    void forward(line);
  }
});
process.stdin.on("end", () => {
  if (buffer.trim()) void forward(buffer);
});
