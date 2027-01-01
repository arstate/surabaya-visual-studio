import "server-only";
import { ALLOWED_MODULES } from "@/lib/ui-control";
import { PROJECT_STUDIO_TOOL_DEFINITIONS } from "./project-studio-tools";
import type { AiToolDefinition } from "./types";

export const AI_TOOL_DEFINITIONS: AiToolDefinition[] = [
  ...PROJECT_STUDIO_TOOL_DEFINITIONS,
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Cari berita Surabaya (Google News RSS) atau pencarian web umum bebas (tren desain, referensi motion, tutorial, artikel nasional/global). Gunakan scope 'auto' (default), 'berita_surabaya', atau 'web_umum'.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci pencarian." },
          scope: {
            type: "string",
            enum: ["auto", "berita_surabaya", "web_umum"],
            description: "Default 'auto': berita Surabaya jika bernuansa lokal, web_umum jika topik bebas.",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_radar_issues",
      description:
        "Ambil isu terkini Surabaya dari Radar Isu lokal (sudah difilter pagar netralitas ASN).",
      parameters: {
        type: "object",
        properties: {
          forceRefresh: { type: "boolean", description: "true untuk menarik ulang RSS terbaru." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_posts",
      description:
        "Cari postingan @surabaya dari database lokal berdasarkan kata kunci, shortcode/link IG, tipe media (all/reel/feed/carousel/photo), atau bulan (YYYY-MM).",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci judul/caption atau kode/link Instagram." },
          mediaType: {
            type: "string",
            enum: ["all", "reel", "feed", "carousel", "photo"],
            description: "Filter jenis unggahan. 'feed' mencakup photo + carousel.",
          },
          month: { type: "string", description: "Opsional format YYYY-MM, misalnya 2026-12." },
          sortBy: {
            type: "string",
            enum: ["newest", "oldest", "likes", "likes_asc", "comments", "interaction", "interaction_asc"],
            description: "Urutan hasil. Gunakan interaction_asc atau likes_asc untuk mencari postingan performa terendah/paling gagal.",
          },
          limit: { type: "number", minimum: 1, maximum: 20, description: "Jumlah maksimal hasil (default 8)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_post_detail",
      description:
        "Ambil detail lengkap satu postingan/Reel Instagram berdasarkan shortcode atau URL (cek SQLite lokal, Meta Graph API jika berizin, dan fallback embed publik Instagram untuk semua peran termasuk caption, statistik, serta ketersediaan video MP4).",
      parameters: {
        type: "object",
        properties: {
          ref: { type: "string", description: "Shortcode (misal DS73jPfETeM) atau URL Instagram lengkap." },
          includeMediaVision: {
            type: "boolean",
            description: "true (default) untuk memeriksa media cover/video MP4 <= 6 MB.",
          },
        },
        required: ["ref"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_ig_post",
      description:
        "Alias khusus untuk mencari postingan/Reel IG lama (misal dari @surabaya atau @sapawargasby) via SQLite + paginasi Meta Graph API, auto-cache ke SQLite, dan siapkan media visual untuk analisis.",
      parameters: {
        type: "object",
        properties: {
          urlOrCode: { type: "string", description: "Shortcode atau tautan Instagram lengkap." },
          username: { type: "string", description: "Opsional username akun IG (tanpa @)." },
          includeMediaVision: { type: "boolean" },
        },
        required: ["urlOrCode"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_url",
      description:
        "Ambil isi halaman web publik atau pin Pinterest secara aman (SSRF-safe): membaca og:title, og:description, og:image (untuk analisis visual), dan cuplikan teks.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "URL http/https publik (misal pinterest.com/pin/...)." },
          includeImageVision: { type: "boolean", description: "true (default) untuk melampirkan og:image ke vision." },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_feed_analytics",
      description:
        "Ambil ringkasan analitik performa @surabaya (total post, pengikut, rata-rata suka/komentar, format terbaik, tren bulanan, dan top post).",
      parameters: {
        type: "object",
        properties: {
          topLimit: { type: "number", minimum: 1, maximum: 10 },
          month: { type: "string", description: "Opsional filter bulan YYYY-MM." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "sync_meta_feed",
      description:
        "Tarik ulang postingan terbaru @surabaya dari Meta Graph API (read-only) atau tarik penuh satu bulan tertentu (YYYY-MM).",
      parameters: {
        type: "object",
        properties: {
          month: { type: "string", description: "Opsional YYYY-MM untuk menarik 1 bulan penuh." },
          limit: { type: "number", minimum: 20, maximum: 200 },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_reviews",
      description: "Lihat daftar Proyek beserta status ACC/revisi, skor, PIC, dan komentar terbuka.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["all", "menunggu", "revisi", "acc"] },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_brief_preview",
      description: "Susun pratinjau brief 5 slide dan cek kepatuhan lokal/netralitas ASN.",
      parameters: {
        type: "object",
        properties: {
          rawText: { type: "string" },
          format: { type: "string", enum: ["4:5", "9:16"] },
          contentType: { type: "string", enum: ["A", "B", "C", "D", "E", "F", "G"] },
        },
        required: ["rawText"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "evaluate_content_idea",
      description: "Uji kelayakan ide konten terhadap arsip @surabaya dan aturan netralitas ASN.",
      parameters: {
        type: "object",
        properties: {
          idea: { type: "string" },
        },
        required: ["idea"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "navigate_view",
      description:
        "Siapkan aksi perpindahan halaman Surabaya Visual Studio atau buka/tutup modal pengaturan.",
      parameters: {
        type: "object",
        properties: {
          tab: { type: "string", enum: [...ALLOWED_MODULES, "settings"] },
          payload: { type: "string", description: "Opsional teks rilis jika menuju brief." },
        },
        required: ["tab"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_saved_references",
      description:
        "Baca daftar kelompok koleksi dan item referensi Instagram / Fresh Idea yang tersimpan di Radar & Ide.",
      parameters: {
        type: "object",
        properties: {
          collectionId: { type: "string", description: "Opsional ID kelompok koleksi tertentu." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_ig_trends",
      description:
        "Cari referensi konten Instagram yang sedang ramai dari berbagai akun publik Surabaya atau username tertentu.",
      parameters: {
        type: "object",
        properties: {
          username: { type: "string", description: "Opsional @username IG target." },
          query: { type: "string", description: "Kata kunci topik (mis: kota lama, kuliner, banjir)." },
          category: {
            type: "string",
            enum: ["semua", "kota", "wisata", "transportasi", "kuliner", "event", "edukasi"],
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "load_skill",
      description:
        "Muat panduan spesialis SVS secara progresif (humanizer, brainstorming, uji-netralitas, bedah-draf, brief-carousel, performa-feed, caveman-ultra, ponytail-yagni) sesuai kebutuhan tugas.",
      parameters: {
        type: "object",
        properties: {
          skillId: {
            type: "string",
            enum: [
              "humanizer",
              "brainstorming",
              "uji-netralitas",
              "bedah-draf",
              "brief-carousel",
              "performa-feed",
              "caveman-ultra",
              "ponytail-yagni",
            ],
          },
        },
        required: ["skillId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_project_detail",
      description:
        "Baca detail lengkap satu proyek review (judul, kode, brief, storyboard beserta scene.id/hasFrame/frameUrl, moodboard beserta url gambar, status, skor, PIC, OPD, & komentar). Wajib dipanggil sebelum generate_storyboard_frame / generate_storyboard_frames_batch jika belum tahu sceneId asli.",
      parameters: {
        type: "object",
        properties: {
          ref: { type: "string", description: "ID proyek, kode proyek, atau sebagian judul proyek." },
        },
        required: ["ref"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_gsm_rules",
      description:
        "Ambil panduan resmi GSM v1.0 #BanggaSurabaya (warna baku, safe-zone 4:5/9:16, kategori A–G, kata terlarang, & aturan hashtag).",
      parameters: {
        type: "object",
        properties: {
          topic: {
            type: "string",
            enum: ["all", "colors", "safe_zones", "categories", "forbidden_words", "hashtags"],
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_chat_memory",
      description:
        "Cari pembahasan atau keputusan dari sesi Agent sebelumnya milik pengguna yang sedang login.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci topik/keputusan/kode proyek yang ingin diingat." },
          limit: { type: "number", minimum: 1, maximum: 12 },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_project",
      description:
        "Buat proyek baru langsung di SQLite/Ruang Proyek (lengkap dengan brief, moodboard, dan storyboard awal). Panggil HANYA bila user secara eksplisit meminta membuat atau menyimpan proyek baru.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Judul proyek (min 3, maks 120 karakter)." },
          projectKind: { type: "string", enum: ["carousel", "reels", "poster", "custom"] },
          format: { type: "string", enum: ["4:5", "9:16"] },
          category: { type: "string", enum: ["A", "B", "C", "D", "E", "F", "G"] },
          seedText: { type: "string", description: "Isi brief awal lengkap (maks 12000 karakter)." },
          briefSections: {
            type: "array",
            description:
              "Disarankan untuk Carousel/Reels: daftar terstruktur per slide/scene agar tiap bagian brief langsung terisi rapi (bukan menumpuk di Slide 01).",
            items: {
              type: "object",
              properties: {
                label: { type: "string", description: "Misal 'SLIDE 01 · HOOK' atau '0–3 DTK · HOOK'." },
                title: { type: "string" },
                html: { type: "string", description: "HTML sederhana aman (<p>, <strong>, <ul>, <li>, <br>)." },
                accent: { type: "string", enum: ["red", "yellow", "mint", "orange", "green"] },
                durationSec: { type: "number" },
              },
              required: ["title", "html"],
            },
          },
          caption: { type: "string", description: "Draf caption awal (maks 1800 karakter)." },
          dueDate: { type: "string", description: "Opsional tenggat YYYY-MM-DD." },
          opd: { type: "string", description: "Opsional unit OPD." },
          moodboard: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: { type: "string", enum: ["image", "link", "palette", "note"] },
                title: { type: "string" },
                url: { type: "string" },
                hex: { type: "string" },
                note: { type: "string" },
              },
              required: ["kind", "title"],
            },
          },
          storyboard: {
            type: "array",
            description:
              "Pecah setiap scene menjadi minimal 2–4 shot bervariasi (sceneNumber sama, shotNumber 1,2,3...) dengan variasi shotSize (WS/MS/CU/ECU/POV/OTS) & movement.",
            items: {
              type: "object",
              properties: {
                sceneNumber: { type: "number" },
                shotNumber: { type: "number" },
                title: { type: "string" },
                durationSec: { type: "number" },
                shotSize: { type: "string" },
                movement: { type: "string" },
                gear: { type: "string" },
                location: { type: "string" },
                extInt: { type: "string", enum: ["EXT", "INT"] },
                sound: { type: "boolean" },
                preferred: { type: "boolean" },
                visual: { type: "string" },
                onScreenText: { type: "string" },
                voiceover: { type: "string" },
                frameUrl: { type: "string" },
              },
              required: ["title", "visual"],
            },
          },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_reference",
      description:
        "Simpan referensi postingan IG, pin Pinterest, tautan web, atau ide konten ke Koleksi Tersimpan SQLite. Panggil HANYA bila user secara eksplisit meminta menyimpan referensi atau ide.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Judul referensi (maks 200 karakter)." },
          kind: { type: "string", enum: ["ig_post", "fresh_idea"] },
          collectionId: { type: "string", description: "Opsional ID koleksi tujuan." },
          newCollectionName: { type: "string", description: "Opsional buat koleksi baru dengan nama ini." },
          caption: { type: "string" },
          sourceAccount: { type: "string" },
          mediaType: { type: "string", enum: ["reel", "carousel", "photo"] },
          aspectRatio: { type: "string", enum: ["4:5", "9:16", "1:1"] },
          thumbUrl: { type: "string" },
          mediaUrl: { type: "string" },
          permalink: { type: "string" },
          likes: { type: "number" },
          comments: { type: "number" },
          ideaJson: { type: "string", description: "Opsional ringkasan JSON ide segar." },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "emit_ui_action",
      description:
        "Siapkan tombol aksi kontekstual di antarmuka Agent (misal buka modul, kirim teks ke Brief & Slide, atau sinkronkan feed) tanpa memaksa jawaban dalam format JSON.",
      parameters: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["navigate", "seed_brief", "sync_feed", "open_settings"],
          },
          target: { type: "string", enum: [...ALLOWED_MODULES] },
          label: { type: "string", description: "Label tombol singkat Bahasa Indonesia." },
          payload: { type: "string", description: "Opsional teks rilis jika type=seed_brief." },
        },
        required: ["type", "label"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "local_mcp_search",
      description:
        "Cari server & tool MCP lokal yang sedang online pada mesin user (Figma Bridge, FigCraft, Office, SEO MCP, workspace file/shell, dll.). Hemat token: selalu mulai dari sini sebelum memanggil tool lokal.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Kata kunci pencarian nama server/tool (opsional)." },
          server: { type: "string", description: "Filter nama server tertentu (opsional)." },
          agentId: { type: "string", description: "ID perangkat Local Hub spesifik (opsional)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "local_mcp_get_schema",
      description:
        "Ambil inputSchema lengkap untuk 1 tool lokal spesifik sebelum memanggilnya lewat local_mcp_call.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string", description: "Nama server MCP lokal (mis. figma-bridge, workspace)." },
          tool: { type: "string", description: "Nama tool spesifik." },
          agentId: { type: "string", description: "ID perangkat Local Hub (opsional)." },
        },
        required: ["server", "tool"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "local_mcp_call",
      description:
        "Panggil tool pada Local MCP Hub milik user yang sedang login (termasuk Figma Desktop, MCP stdio/HTTP lokal, dan workspace local_fs_read/write/edit/local_shell_run). Aksi write/edit/shell wajib izin aktif & persetujuan user di drawer Agent.",
      parameters: {
        type: "object",
        properties: {
          server: { type: "string", description: "Nama server MCP lokal (mis. figma-bridge, workspace)." },
          tool: { type: "string", description: "Nama tool yang dipanggil." },
          args: { type: "object", description: "Argumen JSON untuk tool tersebut." },
          agentId: { type: "string", description: "ID perangkat Local Hub (opsional)." },
        },
        required: ["server", "tool"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "local_mcp_list_servers",
      description:
        "Lihat daftar semua server MCP lokal yang terdaftar di ~/.svs-mcp/servers.json (status enabled/online & jumlah tool, tanpa env/token/command).",
      parameters: {
        type: "object",
        properties: {
          agentId: { type: "string", description: "ID perangkat Local Hub (opsional)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "local_mcp_configure_server",
      description:
        "Ajukan penambahan, pengaktifan, penonaktifan, atau penghapusan server MCP lokal (termasuk SEO MCP baru) pada ~/.svs-mcp/servers.json. WAJIB melalui persetujuan user di drawer Agent; JANGAN pernah menyertakan API key/secret di parameter atau chat.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["add", "enable", "disable", "remove"] },
          name: { type: "string", description: "Nama unik server (huruf/angka/dash/underscore)." },
          transport: { type: "string", enum: ["stdio", "http"], description: "Untuk action='add'." },
          command: { type: "string", description: "Command eksekusi untuk transport='stdio'." },
          args: { type: "array", items: { type: "string" }, description: "Argumen command untuk transport='stdio'." },
          url: { type: "string", description: "URL loopback (127.0.0.1/localhost) untuk transport='http'." },
          agentId: { type: "string", description: "ID perangkat Local Hub (opsional)." },
        },
        required: ["action", "name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_user_questions",
      description:
        "Tampilkan popup pertanyaan interaktif ala OpenCode kepada user sebelum menyusun skrip/shotlist/brief/konsep produksi lengkap atau sebelum memanggil tool mutasi proyek (`create_project`, `curate_moodboard`, `update_project_brief_storyboard`, `generate_storyboard_frame`, `generate_storyboard_frames_batch`). Gunakan saat detail penting belum jelas (durasi, audio/VO, sumber visual, tujuan/CTA, rasio, target editing, simpan ke proyek vs teks chat). Setelah memanggil tool ini, tunggu jawaban user dan jangan mengarang skrip penuh.",
      parameters: {
        type: "object",
        properties: {
          intro: {
            type: "string",
            description: "1 kalimat singkat pembuka sebelum popup (opsional).",
          },
          questions: {
            type: "array",
            minItems: 1,
            maxItems: 5,
            items: {
              type: "object",
              properties: {
                header: {
                  type: "string",
                  description: "Label tab pendek maks 24 karakter (mis. Durasi, Audio, Visual, Tujuan, Simpan).",
                },
                question: {
                  type: "string",
                  description: "Pertanyaan spesifik dan ringkas dalam Bahasa Indonesia.",
                },
                multiple: {
                  type: "boolean",
                  description: "true jika user boleh memilih lebih dari satu opsi.",
                },
                options: {
                  type: "array",
                  minItems: 2,
                  maxItems: 5,
                  items: {
                    type: "object",
                    properties: {
                      label: {
                        type: "string",
                        description: "Teks opsi singkat (1–5 kata). Taruh '(Disarankan)' pada opsi terbaik.",
                      },
                      description: {
                        type: "string",
                        description: "Penjelasan ringkas konsekuensi opsi.",
                      },
                    },
                    required: ["label"],
                  },
                },
              },
              required: ["header", "question", "options"],
            },
          },
        },
        required: ["questions"],
      },
    },
  },
];
