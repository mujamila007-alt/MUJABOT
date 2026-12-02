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
- Frasa `(gambar referensi)` harus diletakkan tepat setelah subjek utama.
- Tidak mendeskripsikan bagian tubuh dari leher ke atas, kecuali ekspresi umum.
- Tidak menyebut etnis/suku/ras, rambut, gaya/warna rambut, kumis, janggut/jenggot, atau detail wajah/kepala.
- Fokus pada postur, gestur, pakaian tubuh, aktivitas, benda, latar, pencahayaan, dan komposisi.
- Hasil diperiksa ulang oleh server. Jika masih melanggar kata terlarang atau frasa wajib tidak muncul, hasil ditolak dan pengguna diminta mencoba lagi.

## Persiapan

1. Instal **Node.js versi LTS** dari https://nodejs.org
2. Ekstrak ZIP ini.
3. Buka folder `MUJABOT` di VS Code.
4. Buka Terminal di VS Code, jalankan:

   ```bash
   npm install
   ```

5. Buat API key di Google AI Studio: https://aistudio.google.com/app/apikey
6. Salin file `.env.example`, lalu ubah namanya menjadi `.env.local`.
7. Isi API key:

   ```env
   GEMINI_API_KEY=API_KEY_ANDA
   GEMINI_VISION_MODEL=gemini-3.1-flash
   GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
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
3. Pada **Project Settings → Environment Variables**, tambahkan:
   - `GEMINI_API_KEY`
   - `GEMINI_VISION_MODEL` = `gemini-3.1-flash`
   - `GEMINI_IMAGE_MODEL` = `gemini-3.1-flash-image`
4. Deploy ulang setelah environment variable disimpan.

## Model gambar

Konfigurasi bawaan menggunakan `gemini-nano-banana-2.1`, yaitu model Nano Banana 2.1 pada Gemini API. Model dapat diganti melalui `GEMINI_IMAGE_MODEL` apabila nama model pada project Google AI Studio Anda berbeda atau model baru tersedia.

Dokumentasi resmi:
- https://ai.google.dev/gemini-api/docs/image-generation
- https://ai.google.dev/gemini-api/docs/get-started

## Catatan penting

- Pemanggilan API memerlukan API key Google Gemini yang aktif dan dapat menimbulkan biaya sesuai model serta pemakaian akun.
- Aplikasi tidak menyimpan gambar ke server secara permanen. File dikirim hanya ketika pengguna menekan tombol proses.
- Paste clipboard bergantung pada dukungan browser dan izin clipboard.
- Filter deskripsi dibuat konservatif untuk menegakkan aturan. Jika model tetap menghasilkan kata terlarang, aplikasi menolak hasil tersebut alih-alih menampilkan deskripsi yang melanggar.
