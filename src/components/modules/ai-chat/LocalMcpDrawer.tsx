"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Monitor,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from "lucide-react";

interface McpToolMeta {
  name: string;
  description: string;
}

interface McpServerMeta {
  name: string;
  transport: string;
  enabled: boolean;
  online: boolean;
  risky?: boolean;
  toolCount: number;
  tools: McpToolMeta[];
}

interface McpLogEntry {
  id: string;
  server: string;
  tool: string;
  status: string;
  durationMs: number;
  summary: string;
  at: string;
}

interface McpPermissions {
  read: boolean;
  write: boolean;
  edit: boolean;
  shell: boolean;
  mode: "strict" | "free";
}

interface McpAgent {
  id: string;
  label: string;
  status: "online" | "offline";
  deviceInfo: string;
  lastSeenAt: string;
  servers: McpServerMeta[];
  permissions: McpPermissions;
  logs: McpLogEntry[];
}

interface McpApproval {
  id: string;
  agentId: string;
  kind: string;
  server: string;
  tool: string;
  risk: "medium" | "high";
  summary: string;
  detail: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
}

export function LocalMcpDrawer({
  open,
  onClose,
  onSummaryChange,
}: {
  open: boolean;
  onClose: () => void;
  onSummaryChange?: (summary: { onlineCount: number; serverCount: number; pendingApprovals: number }) => void;
}) {
  const [agents, setAgents] = useState<McpAgent[]>([]);
  const [approvals, setApprovals] = useState<McpApproval[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [newLabel, setNewLabel] = useState("Local Hub Saya");
  const [creating, setCreating] = useState(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [setupTab, setSetupTab] = useState<"ai" | "cli">("ai");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000";

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/client-mcp/agents", { cache: "no-store" });
      if (!res.ok) {
        setError("Gagal memuat status Local MCP Hub.");
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        agents?: McpAgent[];
        approvals?: McpApproval[];
      };
      const list = data.agents ?? [];
      const aprs = data.approvals ?? [];
      setAgents(list);
      setApprovals(aprs);
      setError("");
      const onlineAgents = list.filter((a) => a.status === "online");
      const serverCount = onlineAgents.reduce(
        (acc, a) => acc + a.servers.filter((s) => s.enabled).length,
        0,
      );
      onSummaryChange?.({
        onlineCount: onlineAgents.length,
        serverCount,
        pendingApprovals: aprs.length,
      });
    } catch {
      setError("Koneksi ke server terganggu.");
    } finally {
      setLoading(false);
    }
  }, [onSummaryChange]);

  useEffect(() => {
    void loadData();
    const t = window.setInterval(() => {
      void loadData();
    }, open ? 3500 : 12000);
    return () => window.clearInterval(t);
  }, [open, loadData]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const createAgent = async () => {
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/client-mcp/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newLabel.trim() || "Local Hub Saya" }),
      });
      const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !json.ok || !json.token) {
        setError(json.error || "Gagal membuat token pairing.");
        return;
      }
      setFreshToken(json.token);
      setShowAddForm(true);
      await loadData();
    } catch {
      setError("Gagal membuat perangkat baru.");
    } finally {
      setCreating(false);
    }
  };

  const togglePerm = async (agent: McpAgent, key: "read" | "write" | "edit" | "shell") => {
    const next = !agent.permissions[key];
    try {
      const res = await fetch(`/api/client-mcp/agents/${agent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: { [key]: next } }),
      });
      if (!res.ok) {
        setError("Gagal mengubah izin perangkat.");
        return;
      }
      await loadData();
    } catch {
      setError("Gagal mengubah izin perangkat.");
    }
  };

  const setAgentMode = async (agent: McpAgent, mode: "strict" | "free") => {
    const payload =
      mode === "free"
        ? { mode: "free", read: true, write: true, edit: true, shell: true }
        : { mode: "strict" };
    try {
      const res = await fetch(`/api/client-mcp/agents/${agent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: payload }),
      });
      if (!res.ok) {
        setError("Gagal mengubah mode izin perangkat.");
        return;
      }
      await loadData();
    } catch {
      setError("Gagal mengubah mode izin perangkat.");
    }
  };

  const deleteAgent = async (id: string) => {
    try {
      const res = await fetch(`/api/client-mcp/agents/${id}`, { method: "DELETE" });
      if (!res.ok) {
        setError("Gagal memutuskan perangkat.");
        return;
      }
      await loadData();
    } catch {
      setError("Gagal memutuskan perangkat.");
    }
  };

  const decideApproval = async (id: string, approved: boolean) => {
    setDecidingId(id);
    try {
      const res = await fetch(`/api/client-mcp/approvals/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approved }),
      });
      if (!res.ok) {
        setError("Gagal memproses persetujuan.");
      }
      await loadData();
    } catch {
      setError("Gagal memproses persetujuan.");
    } finally {
      setDecidingId(null);
    }
  };

  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!open || !mounted) return null;

  const tokenForCmd = freshToken || "<TOKEN_PAIRING>";
  const unixCmd = `curl -fsSL "${origin}/api/client-mcp/bootstrap?token=${tokenForCmd}&origin=${encodeURIComponent(origin)}" | bash`;
  const winCmd = `irm "${origin}/api/client-mcp/bootstrap?token=${tokenForCmd}&os=win&origin=${encodeURIComponent(origin)}" | iex`;
  const aiPrompt = `Tolong hubungkan mesin local saya ke Surabaya Visual Studio (1-Pintu Local MCP Hub):
1. Pastikan Node.js >= 20 terpasang.
2. Jalankan installer resmi ini:
   - Linux/macOS: ${unixCmd}
   - Windows PowerShell: ${winCmd}
3. Setelah aktif, beri tahu saya path plugin Figma (~/.svs-mcp/figma-plugin/manifest.json) untuk 1x import di Figma Desktop.
4. Jangan kirim API key/secret apa pun ke chat; simpan env lokal di ~/.svs-mcp/servers.json saja.`;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end p-2 sm:p-3">
      <div
        onClick={onClose}
        className="ai-backdrop-in fixed inset-0 bg-[#141414]/45"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Local MCP Hub"
        className="ai-drawer-in-right relative z-10 flex h-full w-full max-w-[440px] flex-col overflow-hidden rounded-[24px] border border-[#EAE6E0] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EAE6E0] px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-[#141414]">Local MCP Hub</h2>
            <p className="text-[11px] text-[#5C5752]">
              1 pintu jembatan ke Figma, MCP local, & file workspace Anda.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadData()}
              aria-label="Muat ulang status MCP"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#EAE6E0] text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Local MCP Hub"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#5C5752] hover:bg-[#F7F5F2] hover:text-[#141414]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

      {/* Scroll body */}
        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto bg-[#FCFBF9] p-5">
          {error ? (
            <div className="rounded-xl border border-[#BE2930]/30 bg-[#FCECEC] px-3 py-2 text-xs text-[#8E1E24]">
              {error}
            </div>
          ) : null}

          {/* Pending Approvals */}
          {approvals.length > 0 ? (
            <section className="space-y-2 rounded-2xl border border-[#F6BA42] bg-[#FFF8E6] p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#7A5200]">
                <ShieldAlert className="h-4 w-4" />
                <span>Menunggu Persetujuan ({approvals.length})</span>
              </div>
              {approvals.map((ap) => (
                <div
                  key={ap.id}
                  className="rounded-xl border border-[#EAE6E0] bg-white p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#141414]">{ap.summary}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        ap.risk === "high"
                          ? "bg-[#FCECEC] text-[#BE2930]"
                          : "bg-[#FFF1D6] text-[#8C5B00]"
                      }`}
                    >
                      {ap.risk}
                    </span>
                  </div>
                  <pre className="mt-2 max-h-28 overflow-auto rounded-lg bg-[#F7F5F2] p-2 text-[10px] text-[#3F3B37]">
                    {JSON.stringify(ap.detail, null, 2)}
                  </pre>
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={decidingId === ap.id}
                      onClick={() => void decideApproval(ap.id, false)}
                      className="cursor-pointer rounded-lg border border-[#EAE6E0] px-3 py-1.5 text-[11px] font-semibold text-[#5C5752] hover:bg-[#F7F5F2]"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={decidingId === ap.id}
                      onClick={() => void decideApproval(ap.id, true)}
                      className="cursor-pointer rounded-lg bg-[#141414] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#BE2930]"
                    >
                      {decidingId === ap.id ? "Memproses..." : "Setujui"}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {/* Add / Pair Local */}
          <section className="rounded-2xl border border-[#EAE6E0] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#141414]">Hubungkan Local Baru</span>
              {agents.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#EAE6E0] bg-[#FCFBF9] px-2.5 py-1 text-[11px] font-semibold text-[#141414] hover:border-[#BE2930]/40"
                >
                  <Plus className="h-3 w-3" />
                  {showAddForm ? "Tutup" : "Hubungkan Local"}
                </button>
              ) : null}
            </div>

            {showAddForm || agents.length === 0 ? (
              <div className="mt-3 space-y-3">
                <div className="flex gap-2">
                  <input
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Nama perangkat local"
                    className="flex-1 rounded-xl border border-[#EAE6E0] bg-white px-3 py-2 text-xs text-[#141414] outline-none focus:border-[#BE2930]"
                  />
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => void createAgent()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#141414] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#BE2930] disabled:opacity-50"
                  >
                    {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    Buat Token
                  </button>
                </div>

                {freshToken ? (
                  <div className="space-y-2 rounded-xl border border-[#6DA06F]/40 bg-[#F2F8F2] p-3">
                    <p className="text-[11px] font-semibold text-[#2E5F30]">
                      Token pairing siap (hanya tampil sekali):
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 truncate rounded-lg bg-white px-2 py-1.5 text-[10px] text-[#141414]">
                        {freshToken}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText("tok", freshToken)}
                        className="cursor-pointer rounded-lg border border-[#EAE6E0] bg-white p-1.5 text-[#141414]"
                      >
                        {copiedKey === "tok" ? <Check className="h-3.5 w-3.5 text-[#6DA06F]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    <div className="flex gap-1 rounded-full border border-[#EAE6E0] bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setSetupTab("ai")}
                        className={`flex-1 cursor-pointer rounded-full py-1 text-[11px] font-semibold ${
                          setupTab === "ai" ? "bg-[#141414] text-white" : "text-[#5C5752]"
                        }`}
                      >
                        Salin Prompt AI Local
                      </button>
                      <button
                        type="button"
                        onClick={() => setSetupTab("cli")}
                        className={`flex-1 cursor-pointer rounded-full py-1 text-[11px] font-semibold ${
                          setupTab === "cli" ? "bg-[#141414] text-white" : "text-[#5C5752]"
                        }`}
                      >
                        1-Baris Cepat
                      </button>
                    </div>

                    {setupTab === "ai" ? (
                      <div className="space-y-1.5">
                        <pre className="max-h-36 overflow-y-auto overflow-x-hidden rounded-lg bg-white p-2.5 text-[10px] leading-relaxed text-[#3F3B37] whitespace-pre-wrap break-all">
                          {aiPrompt}
                        </pre>
                        <button
                          type="button"
                          onClick={() => copyText("ai", aiPrompt)}
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#141414] py-1.5 text-[11px] font-semibold text-white hover:bg-[#BE2930]"
                        >
                          {copiedKey === "ai" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedKey === "ai" ? "Tersalin!" : "Salin Prompt Setup AI Local"}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 text-[10px]">
                        <div>
                          <div className="mb-1 flex items-center justify-between font-semibold text-[#3F3B37]">
                            <span className="inline-flex items-center gap-1"><Terminal className="h-3 w-3" /> Linux / macOS</span>
                            <button type="button" onClick={() => copyText("unix", unixCmd)} className="cursor-pointer underline">
                              {copiedKey === "unix" ? "Tersalin" : "Salin"}
                            </button>
                          </div>
                          <code className="block break-all rounded-lg bg-white p-2 text-[#141414]">{unixCmd}</code>
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between font-semibold text-[#3F3B37]">
                            <span className="inline-flex items-center gap-1"><Terminal className="h-3 w-3" /> Windows PowerShell</span>
                            <button type="button" onClick={() => copyText("win", winCmd)} className="cursor-pointer underline">
                              {copiedKey === "win" ? "Tersalin" : "Salin"}
                            </button>
                          </div>
                          <code className="block break-all rounded-lg bg-white p-2 text-[#141414]">{winCmd}</code>
                        </div>
                      </div>
                    )}
                      <p className="text-[10px] text-[#5C5752]">
                        Catatan: API key MCP (mis. SEO MCP) diisi sendiri di <code>~/.svs-mcp/servers.json</code> lokal, bukan lewat chat.
                      </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Agents list */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold text-[#141414]">Perangkat & Server ({agents.length})</h3>
            {agents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#EAE6E0] p-5 text-center text-xs text-[#5C5752]">
                <Monitor className="mx-auto mb-2 h-6 w-6 text-[#A8A39B]" />
                Belum ada Local MCP Hub terhubung. Buat token di atas untuk menyambungkan Figma, file workspace, dan MCP lokal lainnya.
              </div>
            ) : (
              agents.map((agent) => (
                <div key={agent.id} className="space-y-3 rounded-2xl border border-[#EAE6E0] bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            agent.status === "online" ? "bg-[#6DA06F]" : "bg-[#C7C1B8]"
                          }`}
                        />
                        <span className="truncate text-xs font-bold text-[#141414]">{agent.label}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-[#5C5752]">
                        {agent.status === "online" ? "Online" : "Offline"}
                        {agent.deviceInfo ? ` · ${agent.deviceInfo}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteAgent(agent.id)}
                      title="Putuskan & cabut token"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#EAE6E0] px-2 py-1 text-[10px] font-semibold text-[#BE2930] hover:bg-[#FCECEC]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Putuskan
                    </button>
                  </div>

                  {/* Permission mode + toggles */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#5C5752]">
                        <ShieldCheck className="h-3 w-3" /> Mode Izin Agent
                      </p>
                      <div className="inline-flex rounded-full border border-[#EAE6E0] bg-[#F7F5F2] p-0.5">
                        <button
                          type="button"
                          onClick={() => void setAgentMode(agent, "strict")}
                          className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            agent.permissions.mode !== "free"
                              ? "bg-[#141414] text-white"
                              : "text-[#5C5752] hover:text-[#141414]"
                          }`}
                        >
                          Strict
                        </button>
                        <button
                          type="button"
                          onClick={() => void setAgentMode(agent, "free")}
                          className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            agent.permissions.mode === "free"
                              ? "bg-[#BE2930] text-white"
                              : "text-[#5C5752] hover:text-[#141414]"
                          }`}
                        >
                          Bebas
                        </button>
                      </div>
                    </div>
                    {agent.permissions.mode === "free" ? (
                      <p className="rounded-lg border border-[#BE2930]/25 bg-[#FCECEC] px-2.5 py-1.5 text-[10px] leading-snug text-[#8E1E24]">
                        Mode Bebas aktif: semua aksi read/write/edit/shell &amp; MCP langsung jalan tanpa popup persetujuan, tanpa limit 30/menit, dan tanpa blokir path workspace.
                      </p>
                    ) : null}
                    <div className="grid grid-cols-4 gap-1.5">
                      {(["read", "write", "edit", "shell"] as const).map((k) => {
                        const active = agent.permissions.mode === "free" || agent.permissions[k];
                        const danger = k === "shell" || k === "write" || k === "edit";
                        return (
                          <button
                            key={k}
                            type="button"
                            disabled={agent.permissions.mode === "free"}
                            onClick={() => void togglePerm(agent, k)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-bold uppercase transition-colors disabled:cursor-default disabled:opacity-90 ${
                              active
                                ? danger
                                  ? "cursor-pointer border-[#BE2930] bg-[#FCECEC] text-[#8E1E24]"
                                  : "cursor-pointer border-[#6DA06F] bg-[#EEF6EE] text-[#2E5F30]"
                                : "cursor-pointer border-[#EAE6E0] bg-[#F7F5F2] text-[#7A746C]"
                            }`}
                          >
                            {k}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Servers */}
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-semibold text-[#5C5752]">
                      Server MCP ({agent.servers.length})
                    </p>
                    {agent.servers.length === 0 ? (
                      <p className="text-[10px] text-[#8A847C]">Menunggu registrasi katalog dari hub local...</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {agent.servers.map((srv) => (
                          <span
                            key={srv.name}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                              !srv.enabled
                                ? "border-[#EAE6E0] bg-[#F7F5F2] text-[#8A847C] line-through"
                                : srv.online
                                  ? "border-[#6DA06F]/40 bg-[#F2F8F2] text-[#2E5F30]"
                                  : "border-[#EAE6E0] bg-white text-[#5C5752]"
                            }`}
                          >
                            {srv.name}
                            <span className="opacity-70">({srv.toolCount})</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent logs */}
                  {agent.logs.length > 0 ? (
                    <div className="space-y-1 border-t border-[#EAE6E0] pt-2">
                      <p className="text-[10px] font-semibold text-[#5C5752]">Log Terakhir ({agent.logs.length})</p>
                      <div className="max-h-32 space-y-1 overflow-y-auto">
                        {agent.logs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#F7F5F2] px-2 py-1 text-[10px]"
                          >
                            <span className="truncate font-mono text-[#141414]">
                              {l.server}.{l.tool}
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${
                                l.status === "ok"
                                  ? "text-[#2E5F30]"
                                  : l.status === "pending"
                                    ? "text-[#8C5B00]"
                                    : "text-[#BE2930]"
                              }`}
                            >
                              {l.status} · {l.durationMs}ms
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </section>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
