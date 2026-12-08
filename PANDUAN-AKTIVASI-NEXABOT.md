# Aktivasi Nexabot di MUJABOT v1.4.3

Dokumentasi ini dibuat berdasarkan screenshot dokumentasi Nexabot yang disediakan pengguna pada 8 Desember 2026.

## 1. Environment Variable Vercel

Tambahkan satu secret:

- Name: `NEXA_API_KEY`
- Value: API Key Nexabot yang dibuat dari Nexabot Developer Dashboard.
- Environments: Production, Preview, Development.

Jangan menaruh token di frontend, `localStorage`, GitHub, atau screenshot publik. Kode server membaca `process.env.NEXA_API_KEY` dan mengirimnya melalui header `x-api-key`.

Setelah menyimpan variable, lakukan Redeploy agar fungsi baru menerima secret.

## 2. Fitur gambar Nexabot

Provider **Nexabot** muncul pada App Generate Gambar dan App Studio Pose.

- Model: `nano_banana_pro_2_1` (Nano Banana Pro 2.1).
- Endpoint: `POST https://nexabot.id/api/v1/image`.
- Header: `x-api-key: <secret>` dan `Content-Type: application/json`.
- Body:
  - `prompt`: wajib, maksimal 4.000 karakter.
  - `images`: opsional, array data URI gambar PNG/JPG/WEBP; dokumentasi mengizinkan sampai 10 gambar.
  - `aspect`: `auto`, `1:1`, `16:9`, `9:16`, `4:5`, `5:4`, `3:2`, atau `2:3`.
- Respons sukses memuat `image.url`, `width`, `height`, `model`, `model_label`, `aspect`, `credit_cost`, dan `balance`.
- Proses bersifat synchronous, umumnya 30–60 detik. Tidak ada `job_id` dan tidak ada polling untuk endpoint gambar.
- Harga pada dokumentasi: 0,5 kredit per gambar. Periksa saldo dashboard sebelum membuat banyak gambar.
- Kode backend menetapkan maxDuration 240 detik untuk memberi ruang pada proses sinkron.

## 3. Fitur video Nexabot

Menu baru **App Generate Video** memakai Omni Flash 1.2.

Endpoint submit:
`POST https://nexabot.id/api/v1/api`

Body yang didukung pada UI:

- `model`: `omni_flash`.
- `mode`: `t2v` (text-to-video), `sfv` (start-frame-to-video), atau `i2v` (ingredients-to-video).
- `prompt`: wajib, maksimal 4.000 karakter oleh validasi MUJABOT.
- `ratio`: `1` untuk landscape 16:9 atau `2` untuk portrait 9:16.
- `resolution`: `720` atau `1080`.
- `duration`: 3–15 detik.
- `media`: satu data URI gambar untuk mode `sfv` atau `i2v`.

Submit mengembalikan `job_id` dan status awal seperti `queued`. MUJABOT memantau melalui:

`GET https://nexabot.id/api/v1/jobs/:id`

Polling dilakukan setiap 3 detik sampai status `done` atau `failed`. Status yang didokumentasikan adalah `queued`, `processing`, `done`, dan `failed`.

Download:
`GET https://nexabot.id/api/v1/jobs/:id/download`

Video diproxy melalui backend Vercel agar API Key tidak pernah dikirim ke browser. Endpoint proxy meneruskan header Range untuk mendukung pemutaran/seek pada video. Dokumentasi Nexabot menyebut file hasil dihapus 30 menit setelah job selesai; unduh dan simpan segera.

## 4. Status API dan saldo

`GET /api/nexabot/status` adalah endpoint internal MUJABOT. Backend memeriksa:

- `GET https://nexabot.id/api/v1/api/credit`
- `GET https://nexabot.id/api/v1/image`

Status UI:
- `ACTIVE`: secret tersedia dan endpoint credit berhasil dihubungi.
- `KEY SET · CHECK`: secret ada tetapi API belum berhasil diperiksa.
- `NOT SET`: `NEXA_API_KEY` belum tersedia pada deployment yang sedang berjalan.

Status ini tidak membuat generate gambar/video dan tidak memotong kredit.

## 5. Endpoint internal MUJABOT

- `POST /api/nexabot/image` — generate gambar sinkron.
- `GET /api/nexabot/image-download?url=...` — proxy download gambar hasil.
- `POST /api/nexabot/video` — submit job video.
- `GET /api/nexabot/video-status?id=...` — polling job.
- `GET /api/nexabot/video-download?id=...` — streaming/download MP4.
- `GET /api/nexabot/status` — cek secret, koneksi, saldo, dan biaya gambar.
- `GET /api/image/providers` — status semua provider image, termasuk Nexabot.

## 6. Keamanan dan batasan

- Secret Nexabot hanya dipakai server-side.
- Semua endpoint internal menolak request lintas-origin.
- Ada rate limit ringan per instance pada endpoint submit.
- Referensi gambar dikompresi di browser menjadi JPEG (maksimum 1.400.000 karakter data URI) sebelum dikirim ke Vercel.
- Kompresi menggunakan canvas dengan penyesuaian kualitas dan dimensi; bila browser gagal mengompresi, UI menampilkan pesan yang jelas dan tidak mengirim job video.
- Download gambar hanya mengizinkan HTTPS pada domain `nexabot.id` dan subdomainnya.
- Download video diteruskan melalui stream backend, bukan mengungkap header API Key.
- Status job dan kredit tidak disimpan ke Supabase.
- Tidak ada perubahan skema, tabel, policy, atau konfigurasi Supabase BLK Meulaboh.

## 7. Batasan fitur versi ini

- Video UI mendukung `t2v`, `sfv`, dan `i2v` dengan satu gambar referensi. Mode reference-video (`r2v`) dan extend belum dimasukkan.
- Generate gambar UI memakai satu foto referensi, walaupun endpoint Nexabot mendukung sampai 10.
- Output image URL harus berasal dari `nexabot.id` atau subdomainnya agar proxy download diizinkan.
- Tes menggunakan API Key asli dan deployment Production harus dilakukan setelah `NEXA_API_KEY` dipasang di Vercel.


## Perbaikan v1.4.1: image fallback dan status

- Nano Banana Pro 2.1 tetap memakai `POST /api/v1/image` (sinkron, menerima hingga 10 referensi). Jika upstream mengembalikan HTTP 503, MUJABOT mencoba ulang maksimal dua kali karena dokumentasi menyatakan 503 tidak memotong kredit.
- Studio Pose dengan Nexabot diproses satu per satu, bukan paralel, agar tidak membanjiri image engine yang sinkron.
- Alternatif text-to-image tersedia melalui Omni Flash 1.2: `POST /api/v1/api` dengan `mode: "img"`, `prompt`, dan `aspect` numerik (1 = 1:1, 2 = 16:9, 5 = 9:16). Respons asynchronous dipantau lewat `GET /api/v1/jobs/:id` dan hasil JPG diambil dari `GET /api/v1/jobs/:id/download`. Mode ini tidak menerima foto referensi.
- Status sidebar menampilkan `KEY VALID`, bukan `ACTIVE`, karena validasi token/saldo tidak menjamin image engine sedang tersedia.

## Remove Watermark

Dokumentasi publik Nexabot yang diberikan berisi 18 endpoint dan tidak mencantumkan endpoint remove-watermark. Tombol Remove Watermark pada dashboard Nexabot belum tersedia sebagai endpoint REST publik pada dokumentasi tersebut. MUJABOT menandainya sebagai belum tersedia; jangan menganggap endpoint download biasa menghapus watermark. Untuk fitur yang benar-benar bekerja, diperlukan endpoint resmi Nexabot atau integrasi layanan remover pihak ketiga yang disetujui pengguna.


## Catatan perbaikan v1.4.4

Video menggunakan helper kompresi gambar yang diimpor secara eksplisit dari `src/lib/imageProviders.js`. Setelah memperbarui source di GitHub, pastikan deployment terbaru Vercel menampilkan versi `v1.4.4` di footer aplikasi. Jika masih menampilkan versi lama, deployment belum menggunakan source terbaru atau browser masih menyimpan cache; lakukan hard refresh setelah deployment berstatus Ready.
