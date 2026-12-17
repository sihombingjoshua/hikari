# Hikari ✦

Aplikasi ringan untuk belajar, braindump, menghubungkan ide, dan riset.
Semua data tersimpan lokal di browser (IndexedDB) — tanpa akun, tanpa server.
Tampilan bertema hangat (oranye/terakota) dengan mode gelap & terang.

![Tampilan Hikari](docs/screenshot.png)

## Menjalankan

```bash
cd hikari
npm install
npm run dev
```

Buka http://localhost:5173

Build produksi (sekaligus menghasilkan service worker PWA):

```bash
npm run build
npm run preview
```

## PWA

Hikari bisa di-install sebagai aplikasi dan tetap jalan offline:

- `npm run build` menghasilkan `manifest.webmanifest`, `sw.js`, dan precache semua aset.
- Setelah build, jalankan `npm run preview` lalu buka http://localhost:4173.
- Tombol **Install** muncul di topbar saat browser mendukung pemasangan.
- Untuk menguji mode offline: buka sekali, lalu hentikan server dan reload halaman.
- Ikon dibuat dengan `node scripts/make-icons.mjs` (tanpa dependensi).

## Fitur

- **Braindump** cepat dari sidebar (`Ctrl+Enter`).
- **Catatan Markdown** dengan preview langsung (GFM: tabel, checklist interaktif, blockquote, code block, dst).
- **Idea connector**: tulis `[[judul catatan]]` untuk menghubungkan ide, lengkap dengan panel **backlinks**.
- **Graph view**: lihat semua catatan dan koneksinya (klik node untuk membuka, drag untuk mengatur).
- **Tag** otomatis dari `#tag` di isi catatan, plus filter lewat sidebar.
- **Tipe catatan**: catatan, ide, riset, sumber.
- **Tampilan fleksibel**: lebar sidebar, daftar catatan, dan editor bisa di-drag (double-click untuk reset), braindump di kiri bisa di-minimize, dan editor punya mode **Split** (tulis + preview) atau **Tab** (satu panel penuh).
- **Flashcards & review**: buat kartu tanya-jawab per catatan (manual, atau otomatis dari baris `Pertanyaan :: Jawaban`), lalu review dengan penjadwalan spaced repetition (SM-2 ringan). Badge di tombol Review menunjukkan kartu yang jatuh tempo, dan statistik review harian tersimpan.
- **Pencarian** global (`Ctrl+K` atau `Ctrl+P`).
- **Export / import**: Markdown, backup JSON, dan import file Markdown.
- **PWA**: bisa di-install dan dipakai offline (manifest + service worker).
- **Tema** gelap/terang yang tersimpan otomatis.

## Shortcut

| Tombol | Aksi |
| --- | --- |
| `Ctrl+N` | Catatan baru |
| `Ctrl+K` / `Ctrl+P` | Fokus pencarian (Enter membuka hasil pertama) |
| `Ctrl+S` | Simpan sekarang |
| `Ctrl+Enter` | Simpan braindump (saat fokus di kotak braindump) |
| `Esc` | Tutup review / graph / menu |

## Struktur

```
src/
  main.ts      # state aplikasi, render UI, event
  db.ts        # penyimpanan IndexedDB (catatan, kartu, meta)
  markdown.ts  # renderer markdown mini + parser wikilink/tag
  graph.ts     # graph view canvas + force layout sederhana
  cards.ts     # penjadwalan spaced repetition (SM-2 ringan)
  import.ts    # parser import Markdown
  types.ts     # tipe data
  util.ts      # helper (uid)
  styles.css   # tema & layout
```
