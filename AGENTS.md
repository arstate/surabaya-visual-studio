# Surabaya Visual Studio — AGENTS.md

@[Project Brain](readme-ai-agent/AGENTS.md)

Ruang kerja lokal Bidang Informasi dan Komunikasi Publik (IKP) Diskominfo Kota Surabaya untuk akun Instagram resmi `@surabaya`.

## Stack, Database & Keamanan
- Next.js 15.5.7 (App Router, TypeScript strict), Tailwind CSS v4, Lucide React, Zod, ExcelJS, SQLite (`data/surabaya-studio.sqlite`).
- Server lokal: `http://127.0.0.1:3000`.
- Middleware & guardrail (`src/middleware.ts`): hanya mengizinkan `localhost`/`127.0.0.1`/`::1` secara bawaan; host tunnel publik diatur eksplisit via env `SVS_TUNNEL_HOST` (comma-separated) atau `SVS_ALLOW_ANY_TRYCLOUDFLARE=1`. Endpoint `/api/mcp` dan `/api/ui-control` selalu dikunci lokal-only; mutasi lintas-situs non-lokal diblokir.
- Autentikasi & RBAC profil (`src/lib/auth.ts`, `src/components/auth/ProfileLoginGate.tsx`, cookie `svs_session`): profil tim IKP dengan peran Admin IKP / Reviewer / Atasan untuk mutasi sensitif seperti `/api/settings`.
- AI lokal (`src/lib/ai.ts`, `src/lib/ai-tools.ts`): `aistudio2api` (`http://127.0.0.1:2048`) dengan model **Gemini 4 Hydrogen** (`gemini-4-hydrogen`) dan **Gemini Helium** (`gemini-helium`), thinking level dinamis (bawaan `medium`), fallback otomatis ke aturan lokal GSM v1.0 di `src/lib/heuristics.ts`. Mendukung AI Chat multi-sesi, lampiran, tool call, dan `PostPickerPopover`.
- Meta Graph API: v22.0 **read-only** via `business_discovery.username(surabaya)` di `src/lib/meta-ig.ts` (tidak pernah publish/edit/reply/DM).

## Struktur Rapi
- `src/config/gsm.ts` — warna baku GSM v1.0 `#BanggaSurabaya`, safe-zone 4:5 (`Y:135–1215`) & 9:16 (`Y:300–1400`), 6 kategori A–F, sampel draf & catatan audit poster.
- `src/types/studio.ts` — seluruh tipe TypeScript bersama.
- `src/data/` — `archive-posts.json` (arsip post nyata) & `seed.ts` (data awal proyek review & radar).
- `src/lib/` — `sqlite.ts`, `store.ts`, `auth.ts`, `ai.ts`, `ai-tools.ts`, `meta-ig.ts`, `feed-analytics.ts`, `radar-rss.ts`, `heuristics.ts`, `file-magic.ts`, `ui-control.ts`, `format.ts`.
- `src/app/api/` — `health`, `auth`, `profiles`, `avatar`, `settings`, `meta-ig`, `meta-feed`, `archive`, `radar`, `export-xlsx`, `media`, `reviews/**`, `ai/{chat,brief,uji-draf,uji-ide,sessions,attachments}`, `mcp`, `ui-control`.
- `src/components/layout/Sidebar.tsx` — navigasi 3 grup: **Utama** (`Beranda`, `AI Chat`), **Produksi** (`Radar & Ide`, `Brief & Slide`, `Uji Draf`, `Ruang Review`), **Data & Acuan** (`Performa & Arsip`, `Panduan GSM`).
- `src/components/ui/` — `ProgressRing`, `CustomDropdown`, `CopyButton`, `ProfileAvatar`, `ReviewGlowCard`, `PostPickerPopover`, `AiThinkingTrace`, `AiMessageMarkdown`, `SettingsModal`.
- `src/components/slides/SlideCanvas.tsx` — renderer slide + overlay safe-zone proporsional/grid 3×3 adaptif/UI Reels + ekspor PNG/SVG (mendukung foto latar, offset, nomor slide & branding).
- `src/components/modules/` — `BerandaView`, `AiChatView`, `RadarView`, `BriefView`, `UjiDrafView`, `ReviewListView`, `ReviewDetailClient`, `PerformaFeedView`, `PanduanView`, `ProfileView`.
- `public/assets/logos/` — 13 SVG vektor resmi `#BanggaSurabaya`.
- `public/assets/images/` — banner editorial & foto sorotan arsip (WebP terkompresi).

## Perintah
- `npm run typecheck` — cek TypeScript strict.
- `npm run build` — build produksi.
- `npm run dev` — jalankan lokal di `127.0.0.1:3000`.
- `npm run start` — jalankan hasil build di `127.0.0.1:3000`.

## Sinkronisasi GitHub
- Repositori publik: `https://github.com/arstate/surabaya-visual-studio` (branch `main`).
- Setiap selesai perubahan signifikan (fitur/fix/refactor/docs), wajib jalankan `npm run typecheck && npm run build` (jika menyentuh kode), lalu commit dan push ke `origin main`.
- Jangan pernah commit `data/` (SQLite, `studio-store.json`, media 500MB+, lampiran), `.env*`, kredensial, atau token.
