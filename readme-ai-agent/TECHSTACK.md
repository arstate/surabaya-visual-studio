# TECHSTACK — Surabaya Visual Studio

## Stack Utama
- **Framework:** Next.js `15.5.7` (App Router, TypeScript `5.8` strict)
- **UI:** React `19.1.0`, Tailwind CSS `v4.1`, `lucide-react`
- **Validasi & Ekspor:** `zod`, `exceljs`
- **Database:** `node:sqlite` (`data/surabaya-studio.sqlite`) + `data/studio-store.json`
- **AI & Search Lokal:**
  - `aistudio2api` (`http://127.0.0.1:2048/v1`) — `gemini-4-hydrogen`, `gemini-helium`, `gemini-3.8-flash`
  - `9router` Search (`http://127.0.0.1:20128/v1/search`) — SearXNG + Google Grounding (`ag`)
  - Browser sidecar `camoucat` (`http://127.0.0.1:8788`) — `/search`, `/browse`, `/ig-profile`, `/ig-embed`
- **PDF Rendering:** `/opt/google/chrome/chrome --headless=new --print-to-pdf` (zero new npm deps)

## ADR (Architectural Decision Records)
- **ADR-01 (Moodboard Kurasi Pinterest, Bukan AI Image Gen):** Foto moodboard wajib berasal dari pencarian pin Pinterest nyata yang dikurasi AI Vision agar referensi visual autentik dan realistis.
- **ADR-02 (Headless Chrome PDF Engine):** Template HTML 16:9 self-contained dengan data-URI gambar lokal dicetak ke PDF via Chrome lokal untuk menjaga tipografi presisi dan nol dependency tambahan.
