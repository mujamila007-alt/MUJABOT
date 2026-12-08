# Aktivasi NexRouter di MUJABOT

## 1. Tambahkan secret di Vercel

Buka Vercel → project `mujabot` → Settings → Environment Variables, lalu tambahkan:

- **Name:** `NEXROUTER_API_KEY`
- **Value:** token yang dibuat dari dashboard NexRouter
- **Environments:** Production, Preview, dan Development sesuai kebutuhan

Jangan menaruh token di source code, `localStorage`, atau file frontend.

## 2. Deploy ulang

Simpan Environment Variable, lalu lakukan Redeploy pada deployment Production atau push source code terbaru ke branch production. Environment Variables baru tidak otomatis masuk ke deployment yang sudah berjalan.

## 3. Pilih NexRouter di MUJABOT

1. Buka App Generate Gambar atau App Studio Pose.
2. Pada bagian Penyedia AI gambar, pilih **NexRouter**.
3. Isi **Model ID NexRouter** dengan ID model yang mendukung image generation dari menu Model Catalog akun NexRouter.
4. Jika daftar model berhasil diambil dari `GET https://api.nexrouter.ai/v1/models`, pilihan yang cocok akan muncul sebagai saran pada kolom model. Kamu juga bisa mengetik ID model secara manual.
5. Masukkan prompt. Untuk image editing, unggah gambar referensi terlebih dahulu.

## 4. Endpoint yang digunakan

- Text-to-image: `POST https://api.nexrouter.ai/v1/images/generations`
- Image-to-image: `POST https://api.nexrouter.ai/v1/images/edits`
- Daftar model: `GET https://api.nexrouter.ai/v1/models`

MUJABOT mengirim API Key dari Vercel Function menggunakan header `Authorization: Bearer ...`. Token tidak dikirim ke browser.

## 5. Arti API Status

- **KEY SET:** `NEXROUTER_API_KEY` ditemukan di environment server Vercel.
- **NOT SET:** secret belum tersedia di environment deployment.
- Status KEY SET tidak menjamin token valid, saldo mencukupi, atau semua model dapat dipakai. Pengujian generate satu gambar tetap diperlukan.

## 6. Jika gagal

- **401:** periksa token di Vercel, lalu redeploy.
- **402:** periksa saldo/kredit atau batas penggunaan NexRouter.
- **403:** token atau akun tidak memiliki akses ke model tersebut.
- **404:** ID model tidak ditemukan atau bukan model gambar.
- **429:** batas permintaan tercapai; tunggu dan coba kembali.
- **Tanpa gambar hasil:** pastikan model mendukung endpoint Images dan format respons `b64_json`.

Dokumentasi NexRouter: https://docs.nexrouter.ai/guide/user/api
