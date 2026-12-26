# Surabaya Visual Studio

Ruang kerja produksi & kurasi konten lokal untuk akun Instagram resmi `@surabaya` (Bidang IKP Diskominfo Kota Surabaya).

## Menjalankan Aplikasi
```bash
npm run dev
# buka http://127.0.0.1:3000
```

## Modul Utama
1. **Beranda** — ringkasan draf pilihan, metrik skor GSM, pengikut `@surabaya` (live/arsip), jadwal pekan ini, antrean persetujuan, unduh Excel `.xlsx`.
2. **Brief & Carousel** — ubah rilis pers OPD menjadi 5 slide, cek 5 poin kepatuhan SOP & netralitas ASN, pratinjau safe-zone/grid 3x3, unduh PNG/SVG, kirim ke ruang review.
3. **Uji Draf** — cek safe-zone Feed 4:5 (`Y:135–1215`) & Reels 9:16 (`Y:300–1400`), overlay tombol UI Reels, unggah gambar lokal, skor kepatuhan & pesan revisi WhatsApp.
4. **Panduan & Arsip** — 6 variasi logo vektor `#BanggaSurabaya`, 7 swatch warna baku GSM v1.0 lengkap RGB/CMYK, 7 catatan audit poster cetak, 6 tipe konten A–F, dan arsip riset 74 post `@surabaya`.
5. **Radar & Uji Ide** — uji ide konten terhadap 74 post `@surabaya`, 2 opsi hook 3 detik, 3 pembanding visual 4:5, dan filter netralitas ASN.
6. **Ruang Review & `/review/[id]`** — komentar per slide, riwayat versi, keputusan ACC yang membuka tombol unduh PNG/SVG.
