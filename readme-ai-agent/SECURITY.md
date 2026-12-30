# SECURITY — Surabaya Visual Studio

## Kebijakan Keamanan Wajib
1. **SSRF & URL Guard (`src/lib/safe-fetch.ts`):** Semua fetch eksternal wajib lewat `resolveSafeTarget` (blokir IP privat/loopback/link-local, pin socket IP, blokir HTTPS→HTTP downgrade) + `isAllowedVisionMediaUrl` untuk download media.
2. **RBAC & Auth (`src/lib/auth.ts`):** Semua mutasi API proyek (`/api/reviews/[id]/*`) wajib cek `getActiveProfile()` dan `isValidProjectId(id)`.
3. **Untrusted Data Fencing:** Hasil web/Pinterest/IG dibungkus `[UNTRUSTED_WEB_DATA]` saat masuk prompt AI dan di-escape saat dirender ke HTML/PDF.
4. **Magic-Byte Verification:** Validasi PNG/JPG/WebP/PDF berbasis header biner sebelum simpan ke `data/media/`.
5. **Larangan Commit Rahasia & Data:** Dilarang commit `data/`, `.env*`, SQLite, atau kredensial.
