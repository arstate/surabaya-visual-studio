# Plan: Upgrade Referensi IG, Koleksi Tersimpan, Fresh Idea & AI Mode Terang

Dokumen rencana implementasi untuk **Surabaya Visual Studio** (`@surabaya`).

---

## 1. Referensi IG Kontekstual (Tidak Terkunci di 7 Akun)

- **Masalah saat ini:** Preset di `IgReferenceSection.tsx` hanya 7 akun statis (`@lovesuroboyo`, `@aslisuroboyo`, `@ini_surabaya`, `@disbudporaparsby`, `@dishubsurabaya`, `@eventsurabaya`, `@surabayafoodies`), sehingga referensi terasa sempit kalau tim mencari topik lain.
- **Solusi Arsitektur:**
  - Tambah **Kategori Topik Kontekstual** (*Kota & Pelayanan Publik*, *Wisata & Heritage*, *Transportasi & Infrastruktur*, *Kuliner & UMKM*, *Event & Pemuda*, *Edukasi & Lingkungan*). Tiap kategori punya **pool multi-akun** (15–25 akun publik Surabaya/Jatim/Pemda yang relevan & terverifikasi `business_discovery`), jadi tidak terkunci di 7 akun.
  - Tambah **Smart Topic-to-Account Routing:** saat user mengetik kata kunci (mis. `kanker`, `banjir`, `tunjungan`, `beasiswa`, `suroboyo bus`), backend otomatis memilih pool akun yang paling cocok + tetap bisa mencari `@username` publik mana saja di Instagram (tidak dibatasi daftar preset).
  - Tambah **Simpan Akun Favorit Tim** di SQLite (`ig_ref_custom_accounts`) supaya akun baru yang sering dipakai tim otomatis muncul jadi chip preset permanen.

---

## 2. Thumbnail Konten, Live Popup Viewer & Smart Download (ZIP / Video)

- **Thumbnail Aspek Rasio Asli:**
  - Kartu Referensi IG menampilkan thumbnail asli konten (`object-cover` sesuai aspek rasio: `aspect-[4/5]` untuk feed/carousel, `aspect-[9/16]` untuk Reels, `aspect-square` jika rasio 1:1), lengkap dengan badge jumlah slide (`1/6`) atau ikon play untuk Reels/Motion.
  - Karena URL CDN Instagram (`scontent-*.cdninstagram.com`) punya expiry/CORS, sediakan **server image/media proxy** (`/api/radar/ig-references/media?url=...`) yang di-whitelist hanya ke domain CDN Instagram/Facebook (`*.cdninstagram.com`, `*.fbcdn.net`) supaya gambar/video selalu tampil lancar & bisa di-fetch untuk ZIP/download.
- **Popup Preview Live (`IgReferencePreviewModal.tsx`):**
  - Klik tombol **Lihat Konten** atau thumbnail -> buka modal preview live:
    - **Carousel / Multi-Slide:** bisa digeser kiri-kanan (`<` / `>`, keyboard arrow, dots indikator) untuk melihat semua slide (`children` dari `business_discovery`).
    - **Reels / Video / Slide Motion:** pemutar `<video controls playsInline>` langsung di dalam popup.
    - **Catatan Teknis Jujur (Anti-Yes-Man):** Meta `business_discovery` mengembalikan `media_url` penuh untuk **Foto & Carousel (termasuk slide video di dalam carousel)**, tetapi untuk **standalone Reels (`VIDEO`)** milik akun eksternal, `business_discovery` sering hanya mengembalikan `thumbnail_url` tanpa `media_url` (batasan resmi Meta API). Untuk standalone Reels yang tidak mengembalikan `media_url` dari API, popup tetap tampilkan preview poster + tombol **Buka di Instagram** & **Unduh Cover/Thumbnail** (dan opsional fallback yt-dlp/fetch server jika diperlukan — nanti kita konfirmasi dulu apakah mau pakai fallback scraper atau cukup API resmi).
- **Aturan Unduh Cerdas:**
  - **Carousel (>1 slide foto atau campur motion/video):** tombol **Unduh ZIP** -> server/client membungkus seluruh slide (`slide-01.jpg`, `slide-02.mp4`, + `caption.txt`) menjadi 1 file `.zip` (`jszip` atau ZIP builder ringan di Node).
  - **Carousel / Feed Motion:** tetap diunduh sebagai **ZIP** berisi semua frame/video slide.
  - **Single Slide Video / Reels (jika `media_url` tersedia):** unduh langsung sebagai **file video `.mp4`**.
  - **Single Foto:** unduh langsung `.jpg`.

---

## 3. Generate Fresh Idea + Save ke Kelompok / Koleksi

- **Generate Fresh Idea:**
  - Di tab **Referensi IG** (dan di dalam popup preview), tambah tombol **Generate Fresh Idea** berbasis AI (`gemini-4-hydrogen` / `gemini-helium` + fallback lokal) yang membaca 3–5 referensi terpilih atau 1 konten spesifik, lalu menghasilkan 3 sudut pandang segar ala `@surabaya` (Hook 3 detik, Format 4:5 / 9:16, Angle lokal Surabaya, CTA).
- **Save & Kelompok Koleksi (`saved_references` & `saved_collections` di SQLite):**
  - Tombol **Simpan** pada setiap kartu referensi IG & setiap hasil **Fresh Idea**.
  - User bisa **pilih atau buat kelompok/folder koleksi** baru (contoh: *Referensi Visual Carousel*, *Ide Reels Kota Lama*, *Bank Hook Layanan Publik*, *Arsip Kuliner & UMKM*).
  - Sub-panel/drawer **Koleksi Tersimpan** di `Radar & Ide` untuk melihat, memfilter per kelompok, menghapus (pakai `ConfirmDeleteModal`), atau langsung kirim ke Brief.

---

## 4. Integrasi ke AI Mode (`AiChatView`) + Re-Theme Terang Tanpa Gradient

- **Input Konteks dari Koleksi & Tren Akun Lain di AI Mode:**
  - Perluas `PostPickerPopover` (atau tambah tab di dalam picker) di `ChatComposer.tsx` menjadi 3 sumber konteks yang bisa dicentang langsung ke chat AI:
    1. **Post `@surabaya`** (yang sudah ada)
    2. **Koleksi Tersimpan** (filter per kelompok save + Fresh Idea tersimpan)
    3. **Tren Akun IG Lain** (ambil langsung dari cache/live `Referensi IG`)
  - Tambah AI tool baru di `src/lib/ai-tools.ts`: `get_saved_references` dan `search_ig_trends` supaya AI juga bisa membaca koleksi tersimpan & tren akun lain secara otomatis saat diajak ngobrol.
- **Update UI AI Mode (`AiChatView` & seluruh sub-komponen `ai-chat/*`):**
  - **Default Hide Sidebar Sesi:** ubah `useState(false)` untuk `sidebarOpen` di `AiChatView.tsx` sehingga saat membuka halaman AI Mode, sidebar riwayat chat otomatis tersembunyi (bisa dibuka kapan saja lewat tombol panel di kiri atas).
  - **Tema Terang Bersih (Light Mode):** ubah palet gelap `#141414` di `AiChatView.tsx`, `ChatSessionSidebar.tsx`, `ChatConversationStream.tsx`, `ChatComposer.tsx`, dan `AiThinkingTrace.tsx` menjadi tema terang GSM v1.0 (`#F2EFEA` / `#FCFBF9` / `#FFFFFF`, border `#EAE6E0`, teks `#141414` & `#5C5752`).
  - **Zero Gradient:** hapus `backgroundImage: radial-gradient(...)` di `AiChatView.tsx` dan pastikan tidak ada class/style gradient di seluruh halaman AI Mode.

---

## 5. Urutan Eksekusi (Milestone)

1. **Fase 1 — Database & Backend Referensi IG:**
   - Tabel SQLite `saved_collections`, `saved_references`, `ig_ref_custom_accounts`.
   - Upgrade `src/lib/ig-references.ts` (multi-kategori kontekstual, `children` slide untuk carousel, proxy media aman, ZIP packager).
   - Endpoints: `/api/radar/ig-references/media`, `/api/radar/ig-references/download`, `/api/radar/saved`, `/api/radar/fresh-idea`.
2. **Fase 2 — UI Referensi IG, Popup Viewer & Koleksi:**
   - Update `IgReferenceSection.tsx` (thumbnail aspek rasio asli, multi-kategori, tombol Simpan & Fresh Idea).
   - Buat `IgReferencePreviewModal.tsx` (carousel slider, video player, tombol Download ZIP/MP4/JPG, Generate Fresh Idea, Save ke Kelompok).
   - Buat `SavedCollectionsDrawer.tsx` / tab Koleksi Tersimpan.
3. **Fase 3 — AI Mode Terang, Auto-Hide Sidebar & Konteks Picker:**
   - Update `AiChatView.tsx`, `ChatSessionSidebar.tsx`, `ChatConversationStream.tsx`, `ChatComposer.tsx`, `AiThinkingTrace.tsx` ke **Light Mode solid tanpa gradient** + `sidebarOpen = false` default.
   - Upgrade `PostPickerPopover.tsx` & `src/lib/ai-tools.ts` agar AI bisa menerima input dari **Koleksi Tersimpan** dan **Tren Akun IG Lain**.
4. **Fase 4 — Verifikasi:**
   - `npm run typecheck && npm run build`, uji endpoint live, restart server, dan push ke `origin main`.
