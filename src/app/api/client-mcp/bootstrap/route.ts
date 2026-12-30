import { NextResponse } from "next/server";
import { isValidPairingTokenFormat } from "@/lib/client-mcp";

export const dynamic = "force-dynamic";

function sanitizeOriginUrl(raw: string | null, fallbackReqUrl: string): string | null {
  const candidate = (raw || new URL(fallbackReqUrl).origin).trim();
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    if (!/^[a-z0-9.:-]+$/i.test(u.host)) return null;
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = (u.searchParams.get("token") || "").trim();
  const osKind = (u.searchParams.get("os") || "unix").trim().toLowerCase();
  const origin = sanitizeOriginUrl(u.searchParams.get("origin"), req.url);

  if (!isValidPairingTokenFormat(token)) {
    return new NextResponse("Token pairing tidak valid.", { status: 400 });
  }
  if (!origin) {
    return new NextResponse("Origin tidak valid.", { status: 400 });
  }

  if (osKind === "win" || osKind === "windows" || osKind === "ps1") {
    const ps = `# Surabaya Visual Studio - Local MCP Hub Bootstrap (Windows PowerShell)
$ErrorActionPreference = "Stop"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[ERROR] Node.js 20+ belum terpasang. Unduh di https://nodejs.org" -ForegroundColor Red
  exit 1
}
$nodeMajor = [int]((node -v).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) {
  Write-Host "[ERROR] Butuh Node.js >= 20 (terdeteksi v$nodeMajor)." -ForegroundColor Red
  exit 1
}
$dir = Join-Path $HOME ".svs-mcp"
$pluginDir = Join-Path $dir "figma-plugin"
$workspace = Join-Path $HOME "SVS-Workspace"
New-Item -ItemType Directory -Force -Path $dir, (Join-Path $pluginDir "dist"), $workspace | Out-Null

$pidFile = Join-Path $dir "hub.pid"
if (Test-Path $pidFile) {
  $oldPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($oldPid -match '^\\d+$') { Stop-Process -Id ([int]$oldPid) -Force -ErrorAction SilentlyContinue }
}

$scriptPath = Join-Path $dir "svs-mcp-hub.mjs"
Invoke-WebRequest -Uri "${origin}/api/client-mcp/agent-script" -OutFile $scriptPath -UseBasicParsing

try {
  $bundle = Invoke-RestMethod -Uri "${origin}/api/client-mcp/figma-plugin" -UseBasicParsing
  if ($bundle.ok -and $bundle.files) {
    Set-Content -Path (Join-Path $pluginDir "manifest.json") -Value $bundle.files."manifest.json" -Encoding UTF8
    Set-Content -Path (Join-Path $pluginDir "dist\\code.js") -Value $bundle.files."dist/code.js" -Encoding UTF8
    Set-Content -Path (Join-Path $pluginDir "dist\\ui.html") -Value $bundle.files."dist/ui.html" -Encoding UTF8
  }
} catch {}

$cfg = @{ url = "${origin}"; token = "${token}"; root = $workspace } | ConvertTo-Json
Set-Content -Path (Join-Path $dir "config.json") -Value $cfg -Encoding UTF8

$logOut = Join-Path $dir "hub.log"
$logErr = Join-Path $dir "hub.err.log"
$proc = Start-Process -FilePath "node" -ArgumentList @($scriptPath, "--auto-discover") -WindowStyle Hidden -RedirectStandardOutput $logOut -RedirectStandardError $logErr -PassThru
Set-Content -Path $pidFile -Value $proc.Id -Encoding ASCII
Write-Host "[OK] SVS Local MCP Hub aktif (PID $($proc.Id))." -ForegroundColor Green
Write-Host "Plugin Figma: $(Join-Path $pluginDir 'manifest.json')"
`;
    return new NextResponse(ps, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const sh = `#!/usr/bin/env bash
set -euo pipefail
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ belum terpasang. Unduh di https://nodejs.org" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "\${NODE_MAJOR:-0}" -lt 20 ]; then
  echo "[ERROR] Butuh Node.js >= 20 (terdeteksi v\${NODE_MAJOR})." >&2
  exit 1
fi
SVS_DIR="\${HOME}/.svs-mcp"
PLUGIN_DIR="\${SVS_DIR}/figma-plugin"
WORKSPACE="\${HOME}/SVS-Workspace"
mkdir -p "\${SVS_DIR}" "\${PLUGIN_DIR}/dist" "\${WORKSPACE}"
chmod 700 "\${SVS_DIR}"

PID_FILE="\${SVS_DIR}/hub.pid"
if [ -f "\${PID_FILE}" ]; then
  OLD_PID="$(cat "\${PID_FILE}" 2>/dev/null || true)"
  if [[ "\${OLD_PID}" =~ ^[0-9]+$ ]] && kill -0 "\${OLD_PID}" 2>/dev/null; then
    kill "\${OLD_PID}" 2>/dev/null || true
    sleep 0.5
  fi
fi

curl -fsSL "${origin}/api/client-mcp/agent-script" -o "\${SVS_DIR}/svs-mcp-hub.mjs"
node -e '
const fs = require("node:fs");
const path = require("node:path");
const dir = process.argv[1];
(async () => {
  try {
    const r = await fetch("${origin}/api/client-mcp/figma-plugin");
    if (!r.ok) return;
    const j = await r.json();
    if (!j.ok || !j.files) return;
    fs.writeFileSync(path.join(dir, "manifest.json"), j.files["manifest.json"]);
    fs.writeFileSync(path.join(dir, "dist/code.js"), j.files["dist/code.js"]);
    fs.writeFileSync(path.join(dir, "dist/ui.html"), j.files["dist/ui.html"]);
  } catch {}
})();
' "\${PLUGIN_DIR}"

node -e '
const fs = require("node:fs");
fs.writeFileSync(process.argv[1], JSON.stringify({
  url: "${origin}",
  token: "${token}",
  root: process.argv[2]
}, null, 2), { mode: 0o600 });
' "\${SVS_DIR}/config.json" "\${WORKSPACE}"

nohup node "\${SVS_DIR}/svs-mcp-hub.mjs" --auto-discover > "\${SVS_DIR}/hub.log" 2>&1 &
NEW_PID=$!
echo "\${NEW_PID}" > "\${PID_FILE}"
echo "[OK] SVS Local MCP Hub aktif (PID \${NEW_PID})."
echo "Log: \${SVS_DIR}/hub.log"
echo "Plugin Figma: \${PLUGIN_DIR}/manifest.json"
`;
  return new NextResponse(sh, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
