# MUJABOT — AI Image Studio

MUJABOT adalah aplikasi web dengan dua menu:
1. **Deskripsi Gambar** — menghasilkan deskripsi visual dalam bahasa Indonesia menggunakan Gemini API.
2. **Generate Gambar** — mengubah gambar referensi berdasarkan prompt menggunakan Cloudflare Workers AI (FLUX.2 Klein 4B image editing) pada kuota gratis.

## Fitur

- Tema gelap dengan aksen hijau neon dan layout responsif.
- Upload gambar melalui tombol pilih file.
- Drag and drop gambar ke area upload.
- Paste gambar langsung dari clipboard menggunakan `Ctrl + V` / `Cmd + V` saat halaman aktif.
- Format gambar: PNG, JPG/JPEG, WEBP. Batas ukuran: 3 MB agar sesuai dengan batas payload standar Vercel Functions.
- Salin hasil deskripsi.
- Preview dan download hasil gambar.
- API key disimpan di server melalui environment variable, bukan di browser.
- Generate gambar image-to-image tidak lagi memakai Gemini Nano Banana sehingga tidak bergantung pada kuota image generation Gemini Free Tier.
- Pembatasan sementara hingga 5 permintaan per menit per alamat IP per instance untuk mengurangi spam (best-effort, bukan rate limit terdistribusi).

## Aturan khusus deskripsi MUJABOT

Mode Deskripsi Gambar memakai instruksi khusus:
- Tidak membuat kalimat pembuka.
- Frasa `(gambar referensi)` diutamakan jika terdengar alami, tetapi tidak menjadi syarat penolakan hasil.
- Tidak mendeskripsikan bagian tubuh dari leher ke atas, kecuali ekspresi umum.
- Tidak menyebut etnis/suku/ras, rambut, gaya/warna rambut, kumis, janggut/jenggot, atau detail wajah/kepala.
- Fokus pada postur, gestur, pakaian tubuh, aktivitas, benda, latar, pencahayaan, dan komposisi.
- Pemeriksaan deskripsi mengikuti jenis subjek agar foto ruangan, bangunan, produk, benda, hewan, dan pemandangan tetap dapat diproses.

## Persiapan

1. Instal **Node.js versi LTS** dari https://nodejs.org
2. Ekstrak ZIP ini.
3. Buka folder `MUJABOT-main` di VS Code.
4. Buka Terminal di VS Code, jalankan:

   ```bash
   npm install
   ```

5. Buat API key Gemini untuk fitur deskripsi gambar: https://aistudio.google.com/app/apikey
6. Buat akun Cloudflare, buka Workers AI, lalu pilih **Use REST API** untuk membuat Workers AI API Token dan menyalin Account ID. Panduan resmi: https://developers.cloudflare.com/workers-ai/get-started/rest-api/
7. Buat file bernama `.env.local` di folder utama project dan isi:

   ```env
   GEMINI_API_KEY=API_KEY_GEMINI_ANDA
   GEMINI_VISION_MODEL=gemini-3.8-flash
   GEMINI_VISION_FALLBACK_MODEL=gemini-3.5-flash-lite

   CLOUDFLARE_ACCOUNT_ID=ACCOUNT_ID_CLOUDFLARE_ANDA
   CLOUDFLARE_API_TOKEN=TOKEN_WORKERS_AI_ANDA
   CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-2-klein-4b
   ```

   Jangan membagikan API key/token dan jangan menuliskannya di file frontend.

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

1. Upload project ke GitHub atau unggah source code yang telah diperbarui.
2. Import repository tersebut di https://vercel.com
3. Pada **Project Settings → Environment Variables**, pastikan variabel berikut tersedia pada Production, Preview, dan Development:
   - `GEMINI_API_KEY` = API Key dari Google AI Studio (untuk deskripsi gambar)
   - `GEMINI_VISION_MODEL` = `gemini-3.8-flash`
   - `GEMINI_VISION_FALLBACK_MODEL` = `gemini-3.5-flash-lite` (opsional)
   - `CLOUDFLARE_ACCOUNT_ID` = Account ID Cloudflare
   - `CLOUDFLARE_API_TOKEN` = API Token dengan izin Workers AI Read/Write
   - `CLOUDFLARE_IMAGE_MODEL` = `@cf/black-forest-labs/flux-2-klein-4b`
4. Simpan environment variables dan deploy ulang.

## Model Generate Gambar Gratis

Generate Gambar menggunakan model Cloudflare Workers AI:

- Model ID: `@cf/black-forest-labs/flux-2-klein-4b`.
- Mendukung pembuatan dan pengeditan gambar dengan hingga 4 gambar referensi.
- API menggunakan `multipart/form-data`, bukan JSON `image_b64`.
- Gambar referensi otomatis diputar sesuai orientasi dan diperkecil menjadi maksimal 511×511 piksel sebelum dikirim.
- Rasio output yang didukung UI: 1:1, 16:9, 9:16, dan 4:3.
- FLUX.2 Klein 4B menggunakan biaya dalam Neurons; Workers AI Free menyediakan alokasi gabungan 10.000 Neurons per hari. Jumlah gambar bergantung pada ukuran output dan penggunaan model lain di akun.
- Kualitas dan karakter hasil dapat berbeda dari Gemini Nano Banana.
- Workers AI Free memiliki alokasi 10.000 Neurons per hari untuk akun. Alokasi digunakan bersama oleh model Workers AI lain di akun dan direset setiap hari pukul 00:00 UTC. Batas aktual gambar per hari bergantung model dan parameter. Jika kuota habis, tunggu reset atau lihat dashboard Cloudflare.
- Periksa halaman harga dan model resmi sebelum penggunaan publik: https://developers.cloudflare.com/workers-ai/platform/pricing/ dan https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/.

## Catatan keamanan dan penggunaan publik

- Token Cloudflare dan API key Gemini hanya disimpan di environment variables server Vercel.
- Jangan menaruh token di `app/page.tsx`, source HTML, atau GitHub.
- Endpoint generate publik menggunakan kuota Workers AI akun pemilik. Kode memiliki rate limit sementara per instance, tetapi serverless dapat berjalan pada beberapa instance. Untuk peluncuran publik, tambahkan verifikasi Turnstile dan rate limit terpusat agar pihak lain tidak menghabiskan kuota harian.
- Aplikasi tidak menyimpan gambar ke server secara permanen. File dikirim hanya ketika pengguna menekan tombol proses.
- Paste clipboard bergantung pada dukungan browser dan izin clipboard.
- Frontend membaca respons API sebagai teks terlebih dahulu agar respons non-JSON dari server tidak memunculkan error parsing.

## Dokumentasi resmi

- Cloudflare Workers AI REST API: https://developers.cloudflare.com/workers-ai/get-started/rest-api/
- Cloudflare img2img model: https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Gemini API: https://ai.google.dev/gemini-api/docs/get-started
