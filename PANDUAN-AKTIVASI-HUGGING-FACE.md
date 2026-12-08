# Aktivasi Hugging Face di MUJABOT

Patch ini menambahkan Hugging Face Inference Providers sebagai provider gambar. Token Hugging Face hanya dibaca oleh Vercel Function; token tidak dimasukkan ke localStorage atau kode frontend.

## 1. Pastikan izin token

Gunakan Hugging Face Fine-grained token dengan izin **Make calls to Inference Providers**. Jangan gunakan Full Access jika tidak diperlukan.

## 2. Tambahkan secret ke Vercel

1. Buka proyek MUJABOT di Vercel.
2. Pilih **Settings → Environment Variables**.
3. Tambahkan nama `HUGGINGFACE_API_TOKEN`.
4. Isi Value dengan token Hugging Face yang baru dibuat.
5. Pilih environment **Production** (tambahkan Preview/Development juga bila digunakan).
6. Klik **Save**.
7. Jalankan **Redeploy** deployment produksi.

Jangan mengirim token melalui chat, commit ke GitHub, atau memasukkannya ke `localStorage`.

## 3. Pilih provider di MUJABOT

1. Buka **App Generate Gambar** atau **App Studio Pose**.
2. Di bagian **Penyedia AI gambar**, pilih **Hugging Face**.
3. Pilih model yang sesuai:
   - `FLUX.1 Schnell`: text-to-image tanpa foto referensi.
   - `FLUX.2 Dev`: prompt teks dan foto referensi; wajib dipilih untuk Studio Pose.
4. Jalankan satu gambar uji terlebih dahulu sebelum menjalankan batch pose.

## 4. Persetujuan model dan lisensi

- FLUX.1 Schnell dapat meminta persetujuan akses pada halaman model Hugging Face. Jika ditolak, buka halaman model dan selesaikan persetujuan yang diminta.
- FLUX.2 Dev memiliki lisensi non-komersial. Periksa ketentuan model sebelum penggunaan komersial atau penggunaan pada layanan publik yang menghasilkan pendapatan.
- Hugging Face Inference Providers merutekan permintaan ke provider yang melayani model. Biaya dan ketersediaan mengikuti model, provider, dan akun Hugging Face. Periksa billing dan harga sebelum batch besar.

## 5. Memahami status

Di **API Settings**, status `TOKEN SET` hanya berarti variabel environment ditemukan oleh server. Status itu bukan tes validitas token, saldo, kuota, atau akses ke model tertentu.

Jika terjadi error:
- `401`: token tidak valid/kedaluwarsa.
- `403`: izin Inference Providers belum benar, model memerlukan persetujuan, atau akses model ditolak.
- `402`: saldo/billing tidak mencukupi.
- `404`: model tidak tersedia melalui provider yang dipilih otomatis.
- `429`: batas penggunaan tercapai.
- `503`: provider sedang sibuk atau model sedang dimuat.

## 6. Batas penggunaan

Endpoint Hugging Face pada patch ini memiliki batas dasar 12 permintaan per menit per alamat IP. Batas dalam memori fungsi Vercel dapat bersifat sementara dan bukan sistem kuota akun yang persisten. Untuk situs publik, tetap aktifkan proteksi akses/login agar pihak lain tidak memakai saldo API pemilik.
