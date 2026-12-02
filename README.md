# MUJABOT — AI Image Studio

MUJABOT adalah aplikasi web dengan dua menu:
1. **Deskripsi Gambar** — menghasilkan deskripsi visual dalam bahasa Indonesia.
2. **Generate Gambar** — membuat gambar baru dari gambar referensi + prompt menggunakan model gambar Nano Banana dari Google Gemini.

## Fitur

- Tema gelap dengan aksen hijau neon dan layout responsif.
- Upload gambar melalui tombol pilih file.
- Drag and drop gambar ke area upload.
- Paste gambar langsung dari clipboard menggunakan `Ctrl + V` / `Cmd + V` saat halaman aktif.
- Format gambar: PNG, JPG/JPEG, WEBP. Batas ukuran: 3 MB agar sesuai dengan batas payload standar Vercel Functions.
- Salin hasil deskripsi.
- Preview dan download hasil gambar.
- API key disimpan di server melalui environment variable, bukan di browser.

## Aturan khusus deskripsi MUJABOT

Mode Deskripsi Gambar memakai instruksi ketat:
- Tidak membuat kalimat pembuka.
- Frasa `(gambar referensi)` diutamakan jika terdengar alami, tetapi tidak menjadi syarat penolakan hasil.
- Tidak mendeskripsikan bagian tubuh dari leher ke atas, kecuali ekspresi umum.
- Tidak menyebut etnis/suku/ras, rambut, gaya/warna rambut, kumis, janggut/jenggot, atau detail wajah/kepala.
- Fokus pada postur, gestur, pakaian tubuh, aktivitas, benda, latar, pencahayaan, dan komposisi.
- Pemeriksaan server menerapkan larangan detail kepala/wajah hanya jika deskripsi membahas manusia. Foto ruangan, bangunan, produk, benda, hewan, dan pemandangan tidak ditolak hanya karena tidak memiliki frasa `(gambar referensi)` atau memuat kata yang kebetulan sama dengan istilah anatomi.

## Persiapan

1. Instal **Node.js versi LTS** dari https://nodejs.org
2. Ekstrak ZIP ini.
3. Buka folder `MUJABOT` di VS Code.
4. Buka Terminal di VS Code, jalankan:

   ```bash
   npm install
   ```

5. Buat API key di Google AI Studio: https://aistudio.google.com/app/apikey
6. Buat file bernama `.env.local` di folder utama project.
7. Isi konfigurasi berikut:

   ```env
   GEMINI_API_KEY=API_KEY_ANDA
   GEMINI_VISION_MODEL=gemini-3.8-flash
   GEMINI_VISION_FALLBACK_MODEL=gemini-3.5-flash-lite
   GEMINI_IMAGE_MODEL=gemini-3.1-flash-image
   ```

   Jangan membagikan API key dan jangan menuliskannya di file frontend.

## Menjalankan aplikasi

Di Terminal VS Code:

```bash
npm run dev
```

Buka browser ke:

```text
http://localhost:3000
```

## Build untuk produksi

```bash
npm run build
npm start
```

## Deploy ke Vercel

1. Upload project ke GitHub.
2. Import repository tersebut di https://vercel.com
3. Pada **Project Settings → Environment Variables**, pastikan variabel berikut tersedia:
   - `GEMINI_API_KEY` = API Key dari Google AI Studio
   - `GEMINI_VISION_MODEL` = `gemini-3.8-flash`
   - `GEMINI_VISION_FALLBACK_MODEL` = `gemini-3.5-flash-lite` (opsional; default ini sudah tersedia di kode)
   - `GEMINI_IMAGE_MODEL` = `gemini-3.1-flash-image`
4. Terapkan nilai model tersebut pada Production, Preview, dan Development. Jika variabel sudah ada dengan nilai model lama, edit nilainya; jangan membuat variabel duplikat.
5. Deploy ulang setelah environment variable disimpan. Vercel menggunakan nilai environment variable yang tersimpan, sehingga mengganti nilai default di kode saja tidak akan mengganti nilai lama di Vercel.

## Ketahanan API Deskripsi Gambar

- Model utama: `gemini-3.8-flash`.
- Model cadangan otomatis: `gemini-3.5-flash-lite`.
- Jika Gemini mengembalikan HTTP 429/5xx atau model utama tidak tersedia, MUJABOT mencoba ulang dengan jeda bertahap lalu beralih ke model cadangan.
- Permintaan deskripsi bersifat stateless (`store: false`) karena aplikasi tidak membutuhkan riwayat percakapan.
- Model cadangan dapat diubah melalui `GEMINI_VISION_FALLBACK_MODEL`.

## Model gambar

Konfigurasi bawaan menggunakan `gemini-3.1-flash-image` (Nano Banana 2). Model gambar dapat diganti melalui `GEMINI_IMAGE_MODEL` jika project Google AI Studio Anda memiliki akses ke model Nano Banana lain. Mode deskripsi menggunakan `gemini-3.8-flash` melalui Interactions API untuk pemahaman gambar.

**Penting tentang biaya:** menurut tabel harga Google Gemini API, model `gemini-3.1-flash-image` tidak menyediakan Free Tier. Fitur Generate Gambar memerlukan project dengan billing/paid tier aktif. Harga standar yang tercantum untuk gambar 1K adalah sekitar US$0,067 per gambar; periksa halaman harga resmi sebelum mengaktifkan billing.

Dokumentasi resmi:
- https://ai.google.dev/gemini-api/docs/image-generation
- https://ai.google.dev/gemini-api/docs/get-started

## Catatan penting

- Pemanggilan API memerlukan API key Google Gemini yang aktif dan dapat menimbulkan biaya sesuai model serta pemakaian akun.
- Aplikasi tidak menyimpan gambar ke server secara permanen. File dikirim hanya ketika pengguna menekan tombol proses.
- Paste clipboard bergantung pada dukungan browser dan izin clipboard.
- Validasi deskripsi dibuat sesuai jenis subjek agar foto interior, arsitektur, produk, hewan, dan pemandangan tetap dapat diproses tanpa memaksakan aturan yang khusus untuk manusia.
- Frontend membaca respons API sebagai teks terlebih dahulu agar respons non-JSON dari server tidak memunculkan error parsing seperti `Unexpected token`.
- Kedua endpoint menggunakan batas waktu permintaan dan pesan error yang menjelaskan masalah API Key, model, kuota, atau timeout.
