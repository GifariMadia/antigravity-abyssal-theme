# Abyssal Pelagic Theme for Antigravity (Preload-Only)

Tema minimalis gelap bertema bawah laut dengan bioluminesensi ubur-ubur untuk aplikasi desktop **Antigravity**, dibangun dari nol agar **100% lokal dan aman**:

- **Preload-Only**: hanya menambahkan skrip UI ke `dist/preload.js` di dalam `app.asar` (`dist/main.js` dan `dist/utils.js` **tidak disentuh sama sekali**).
- **0 akses internet**: tanpa auto-update, tanpa `fetch`, tanpa URL eksternal.
- **0 akses OS saat runtime**: tanpa `csc.exe`/kompilasi `.exe`, tanpa Scheduled Task/watcher, tanpa membaca file percakapan atau token sesi.
- **Backup & Restore terverifikasi SHA-256**: selalu menyimpan backup `app.asar.abyssal-theme.backup` sebelum menimpa, dan memverifikasi integritas seluruh blok ASAR sebelum menulis.

---

## Isi Folder

| File | Fungsi |
|---|---|
| `presets.json` | Daftar preset warna yang mudah diedit atau ditambah sendiri |
| `theme-preload.js` | Runtime tema (CSS tokens, animasi ubur-ubur/caustics, tombol On/Off + `Alt+Shift+T`) |
| `manage-theme.cjs` | CLI lokal (*zero-dependency*) untuk `install`, `restore`, `status`, dan `verify` |
| `install.bat` | Klik ganda untuk memasang / memperbarui tema dari `presets.json` |
| `restore.bat` | Klik ganda untuk mengembalikan Antigravity ke kondisi asli |
| `status.bat` | Klik ganda untuk mengecek status & *dry-run* verifikasi tanpa mengubah file |
| `test-installer.cjs` | Tes otomatis menggunakan `app.asar` tiruan (*mock*) |

---

## Cara Pakai (Windows)

### 1. Cek kompatibilitas dulu (opsional, *read-only*)
Klik ganda **`status.bat`** untuk melihat versi Antigravity yang terdeteksi dan memastikan *dry-run verify* lulus tanpa error.

### 2. Pasang Tema
1. **Tutup Antigravity sepenuhnya** (termasuk ikon di system tray kanan bawah).
2. Klik ganda **`install.bat`**.
3. Buka kembali Antigravity.

*(Jika Antigravity terpasang di folder khusus, Anda bisa drag folder instalasinya ke `install.bat` atau jalankan lewat terminal: `node manage-theme.cjs install "C:\path\ke\Antigravity"`).*

### 3. Kontrol di Dalam Aplikasi
- **`Alt+Shift+T`**: Langsung menghidupkan / mematikan tema (**On/Off**) secara instan (saat **Off**, animasi berhenti 0% CPU dan warna kembali ke bawaan).
- **Tombol `Tema: On` di kanan atas**:
  - Klik bagian kiri tombol untuk **On/Off** cepat.
  - Klik panah **`▾`** di sampingnya untuk mengganti **Preset Warna**, mode animasi (**Jellyfish / Caustics / Static**), **Intensitas**, **Pause/Play**, dan **Glass: On/Off**.

### 4. Kembalikan ke Asli (Restore)
1. **Tutup Antigravity sepenuhnya**.
2. Klik ganda **`restore.bat`**.
3. Buka kembali Antigravity — tampilan kembali 100% ke versi bawaan.

---

## Cara Menambah Preset Warna Sendiri

Buka **`presets.json`** dengan teks editor, lalu tambahkan blok objek baru ke dalam array `"presets"`. Setelah disimpan, tutup Antigravity dan jalankan ulang **`install.bat`** untuk memuat preset baru tersebut.

Contoh menambah preset baru:

```json
{
  "id": "emerald-trench",
  "name": "Emerald Trench",
  "description": "Palung laut zamrud gelap dengan aksen mint dan emas lembut",
  "colors": {
    "background": "#030d0a",
    "sidebar": "#051410",
    "panel": "#09211a",
    "card": "#0e3026",
    "foreground": "#ebfaf4",
    "muted": "#7ea89a",
    "border": "#194a3b",
    "primary": "#34d399",
    "accent": "#60a5fa",
    "caustic": "#fef3c7",
    "codeBg": "#020907",
    "codeString": "#fef3c7",
    "codeKeyword": "#6ee7b7",
    "codeComment": "#5c8577",
    "titlebar": "#030d0a"
  },
  "ocean": {
    "top": "#0d3d30",
    "upperMid": "#082920",
    "mid": "#051a14",
    "lowerMid": "#03100c",
    "bottom": "#020705",
    "washTopRgb": "32, 168, 128",
    "washBottomRgb": "48, 102, 186",
    "kelpTopRgb": "14, 68, 52",
    "kelpMidRgb": "6, 28, 22",
    "kelpBottomRgb": "3, 12, 9",
    "primaryRgb": "52, 211, 153",
    "accentRgb": "96, 165, 250",
    "causticRgb": "254, 243, 199",
    "bellDeepRgb": "32, 148, 118",
    "bellShadowRgb": "8, 42, 34"
  }
}
```

Anda juga bisa mengganti `"defaultPreset"` di baris atas `presets.json` ke `"id"` preset favorit Anda.
