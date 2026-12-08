# MUJABOT — Mujahiid | MujaBot

Aplikasi SPA React + Vite untuk deskripsi gambar, generasi gambar, multi-angle pose, dan text-to-speech dengan tema Dark Liquid Glass.

## Fitur

- App Deskripsi: ekstraksi prompt visual dari gambar menggunakan Gemini 3.1 Flash-Lite.
- App Generate Gambar: multi-provider image-to-image / text-to-image dengan fal.ai FLUX.3 Klein, Replicate FLUX Schnell / Kontext Pro, Hugging Face FLUX, NexRouter Images API, atau Gemini 3.1 Flash Image / Gemini 3 Pro Image.
- App Studio Pose: perencanaan prompt JSON menggunakan Gemini 3.1 Flash-Lite lalu pembuatan beberapa pose paralel dengan provider gambar pilihan, regenerasi per kartu, lightbox, dan ekspor ZIP.
- App TTS: Gemini 3.1 Flash TTS Preview ke WAV dan ElevenLabs ke MP3, plus voice manager.
- Input gambar universal: file picker, drag & drop, dan paste dari clipboard.
- API Settings, status API, toast, localStorage, retry/backoff, serta mode embed `?embed=1`.

## Menjalankan di komputer

1. Install Node.js versi 20 atau lebih baru.
2. Ekstrak ZIP proyek ini.
3. Buka folder `mujabot` di Terminal / Command Prompt.
4. Jalankan:

   ```bash
   npm install
   npm run dev
   ```

5. Buka alamat lokal yang ditampilkan Vite (biasanya `http://localhost:5173`).
6. Klik **API Settings**, masukkan Gemini dan ElevenLabs API Key milik sendiri, lalu simpan.
7. Untuk menjalankan API image provider secara lokal, gunakan `vercel dev` setelah menjalankan `vercel link` dan menambahkan secret di `.env.local`. `npm run dev` hanya menjalankan frontend Vite.

## Deploy ke Vercel

1. Buat repository baru di GitHub, misalnya `MUJABOT`.
2. Upload seluruh isi folder proyek ini ke repository tersebut (bukan folder ZIP-nya).
3. Di Vercel pilih **Add New → Project**, lalu impor repository GitHub.
4. Framework akan terdeteksi sebagai **Vite**. Build command: `npm run build`; output directory: `dist`.
5. Klik **Deploy**. Setiap push ke branch production akan memicu deployment berikutnya.

Untuk mengaktifkan provider gambar, tambahkan secret berikut di Vercel → Project → Settings → Environment Variables, lalu redeploy:

   - `FAL_KEY` untuk fal.ai
   - `REPLICATE_API_TOKEN` untuk Replicate
   - `HUGGINGFACE_API_TOKEN` untuk Hugging Face
   - `NEXROUTER_API_KEY` untuk NexRouter

   Gemini untuk analisis/deskripsi dan TTS masih menggunakan key yang diisi pada API Settings browser. fal.ai, Replicate, Hugging Face, dan NexRouter dipanggil melalui Vercel Functions agar secret provider gambar tidak terekspos di browser.

## NexRouter

1. Tambahkan `NEXROUTER_API_KEY` pada Vercel → Project → Settings → Environment Variables untuk Production, Preview, dan Development sesuai kebutuhan.
2. Redeploy project agar Vercel Functions membaca secret terbaru.
3. Buka App Generate Gambar atau App Studio Pose, pilih provider NexRouter, lalu masukkan ID model gambar dari katalog NexRouter. Jika endpoint katalog dapat diakses, ID model yang cocok akan muncul sebagai saran pada input.
4. MUJABOT memanggil `https://api.nexrouter.ai/v1/images/generations` untuk text-to-image dan `/v1/images/edits` untuk gambar referensi. Tidak semua model yang tampil di katalog mendukung kedua endpoint; pilih model dengan dukungan Images.
5. Label `KEY SET` pada API Status berarti secret ditemukan di Environment Variables, bukan bukti bahwa token, saldo, atau model tertentu sudah teruji.

## Mode embed

Tambahkan `?embed=1` pada URL untuk tampilan embed yang lebih ringkas. Contoh:

```html
<iframe src="https://domain-mujabot-anda.vercel.app/?embed=1" title="MUJABOT" width="100%" height="900" style="border:0;border-radius:24px;overflow:hidden"></iframe>
```

Gunakan `?embed=1&tab=generate` untuk membuka tab Generate Gambar saat embed. Nilai tab yang didukung: `description`, `generate`, `pose`, `tts`.

## Catatan keamanan API Key

Gemini dan ElevenLabs pada modul yang sudah ada masih mengikuti mode koneksi langsung dari browser: API Key disimpan pada `localStorage` browser dengan key `gemini_api_key` dan `elevenlabs_api_key`, kemudian dipakai oleh browser untuk menghubungi provider. Ini praktis untuk aplikasi pribadi, tetapi **bukan penyimpanan rahasia yang aman untuk situs publik**. API Key dapat terlihat oleh pemilik browser melalui DevTools / request jaringan dan dapat diakses skrip yang berjalan pada origin yang sama. Jangan gunakan API Key dengan izin luas atau saldo besar. Untuk layanan publik multi-pengguna, pindahkan panggilan provider ke backend/serverless proxy dan simpan secret hanya di environment server.

ElevenLabs sendiri menyarankan agar API Key tidak diekspos pada kode sisi klien. Karena mode direct-client diminta untuk versi ini, gunakan key dengan scope dan kuota terbatas.

## Model dan kompatibilitas

- Deskripsi, planning pose & AI Auto-Write: `gemini-3.1-flash-lite`.
- Gemini Generate Gambar: `gemini-3.1-flash-image-preview` atau `gemini-3-pro-image-preview`.
- fal.ai: `blackforestlabs/flux-3/klein` (otomatis memilih text-to-image atau edit-image).
- Replicate: `black-forest-labs/flux-schnell` (text-to-image) dan `black-forest-labs/flux-kontext-pro` (image-to-image).
- NexRouter: model gambar dipilih menggunakan ID dari katalog akun NexRouter; MUJABOT memakai `/v1/images/generations` untuk text-to-image dan `/v1/images/edits` untuk foto referensi.
- Gemini TTS: `gemini-3.1-flash-tts-preview`.
- ElevenLabs: `eleven_multilingual_v2` ke output `mp3_44100_128`.

Ketersediaan model, akses API, kuota, dan biaya mengikuti akun serta kebijakan provider dan dapat berubah. Periksa halaman harga/model resmi sebelum menjalankan batch besar.


## Nexabot (v1.4.1)

Lihat [`PANDUAN-AKTIVASI-NEXABOT.md`](./PANDUAN-AKTIVASI-NEXABOT.md) untuk menambahkan `NEXA_API_KEY` di Vercel, menggunakan Nano Banana Pro 2.1 untuk gambar, dan Omni Flash 1.2 untuk video.

## Perbaikan v1.4.4

- Memindahkan kompresi gambar referensi ke modul bersama `src/lib/imageProviders.js`.
- Mengimpor helper secara eksplisit dengan alias `compressReferenceImageForVideo` pada modul video agar tidak ada pemanggilan identifier yang tidak terikat.
- Menggunakan satu jalur kompresi JPEG yang sama untuk gambar referensi pada Studio Pose dan Generate Video, dengan batas payload 1,4 juta karakter.
- Memperjelas instruksi perencanaan pose agar hasil tetap netral, berpakaian sopan, dan tidak sugestif. Filter keselamatan dari provider tetap berlaku.
