# Panduan Aktivasi MUJABOT Multi-Provider

Versi ini menambahkan pilihan provider gambar **fal.ai**, **Replicate**, **Hugging Face**, **NexRouter**, dan **Google Gemini** pada menu **App Generate Gambar** serta **App Studio Pose**.

## Pilihan provider dan model

| Provider | Model | Penggunaan |
|---|---|---|
| fal.ai | FLUX.3 Klein | Text-to-image dan edit foto referensi |
| Replicate | FLUX Schnell | Text-to-image tanpa foto referensi |
| Replicate | FLUX Kontext Pro | Image-to-image dengan foto referensi |
| Hugging Face | FLUX.1 Schnell / FLUX.2 Dev | Text-to-image dan image-to-image (tergantung model) |
| NexRouter | ID model gambar dari katalog akun | Text-to-image dan image editing melalui Images API |
| Gemini | Gemini 3.1 Flash Image Preview | Text-to-image dan image-to-image |
| Gemini | Gemini 3 Pro Image Preview | Opsi Gemini dengan kualitas lebih tinggi |

**Catatan Studio Pose:** tahap perencanaan pose masih memakai Gemini 3.1 Flash-Lite. Karena itu, Gemini API Key tetap dibutuhkan untuk membuat rencana pose, walaupun gambar akhirnya dibuat oleh fal.ai atau Replicate. Jika memilih Replicate untuk Studio Pose, pilih **FLUX Kontext Pro** karena model ini menerima foto referensi.

## 1. Siapkan API Key

- fal.ai: buat API Key dari dashboard fal.ai.
- Replicate: buat API Token dari halaman akun Replicate.
- Hugging Face: buat token Fine-grained dengan izin Inference Providers.
- NexRouter: buat API Key melalui dashboard NexRouter.
- Gemini: gunakan API Key yang sudah dimasukkan melalui tombol **API Settings** di MUJABOT.

Jangan kirim API Key kepada orang lain atau menempelkannya di chat.

## 2. Masukkan secret di Vercel

Buka proyek MUJABOT di Vercel, lalu pilih **Settings → Environment Variables**. Tambahkan:

| Name | Value |
|---|---|
| `FAL_KEY` | API Key dari fal.ai |
| `REPLICATE_API_TOKEN` | API Token dari Replicate |
| `HUGGINGFACE_API_TOKEN` | Token Hugging Face |
| `NEXROUTER_API_KEY` | API Key NexRouter |

Pilih environment **Production**. Jika ingin menguji di Preview atau Development, pilih environment tersebut juga. Simpan semua variabel, lalu lakukan **Redeploy** deployment produksi.

Secret ini dipakai oleh Vercel Functions. Jangan memasukkannya ke `localStorage`, `src/`, atau file `.env` yang diunggah ke GitHub.

## 3. Pastikan status aktif

Setelah deployment selesai, buka MUJABOT dan pilih **API Settings**. Bagian **Image Providers · Server-side** menampilkan `READY` jika secret tersedia di server. Status ini hanya memeriksa keberadaan secret, bukan saldo, kuota, atau validitas token.

## 4. Gunakan provider

1. Buka **App Generate Gambar** atau **App Studio Pose**.
2. Pilih provider dan model pada bagian **Penyedia AI gambar**.
3. Tulis prompt dan unggah gambar jika model yang dipilih mendukung image-to-image.
4. Mulai proses dan tunggu hasilnya.

Untuk NexRouter, pilih model gambar yang tersedia pada katalog akun dan masukkan ID modelnya pada kolom **Model ID NexRouter**. MUJABOT menggunakan `/v1/images/generations` untuk text-to-image dan `/v1/images/edits` untuk gambar referensi.

Untuk Replicate:
- **FLUX Schnell**: hanya membuat gambar dari prompt teks.
- **FLUX Kontext Pro**: mengedit atau membuat variasi dari foto referensi.

## Catatan biaya dan keamanan

Harga dapat berubah dan bergantung pada resolusi, model, serta akun provider. Periksa halaman harga resmi sebelum menjalankan batch besar. Studio Pose mengirim satu permintaan gambar untuk setiap pose; misalnya 10 pose berarti hingga 10 generasi gambar.

Backend membatasi permintaan generate hingga 30 permintaan per menit dari satu alamat IP sebagai perlindungan dasar. Untuk website publik, tetap aktifkan proteksi akses Vercel atau tambahkan sistem login sebelum membagikan situs secara luas.

Proyek Supabase BLK Meulaboh tidak digunakan atau diubah oleh integrasi ini.
