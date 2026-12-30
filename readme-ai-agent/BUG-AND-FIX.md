# BUG-AND-FIX — Surabaya Visual Studio

| Tanggal | Masalah | Akar Masalah | Perbaikan | Commit |
|---|---|---|---|---|
| 2026-12-30 | Trace reasoning AI hilang saat streaming | `onTrace` & `finalData` menimpa seluruh `m.trace` | Merge node non-`live-` & `thoughtLines` inkremental | `0d29ed0` |
| 2026-12-30 | Storyboard AI jadi foto realistis / gelap | Default style `"free"` & kata suasana gelap masuk prompt | Default `"storyboard"`, prefix monokrom + sanitasi gelap | `fc26403` |
| 2026-12-30 | Proyek baru dari AI tidak muncul tanpa refresh | `StudioShell` tidak reload `/api/reviews` pasca `create_project` | Callback `onProjectsChanged` di `AiChatView` → `reloadProjects()` | `bf2dbc5` |
