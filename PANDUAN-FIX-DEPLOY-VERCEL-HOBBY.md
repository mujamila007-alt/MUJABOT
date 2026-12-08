# MUJABOT – Fix Vercel Hobby Function Limit

## Masalah yang ditemukan

Deployment gagal pada tahap `patchBuild` dengan kode:

`exceeded_serverless_functions_per_deployment`

Paket Vercel Hobby membatasi 12 Serverless Functions per deployment. Sebelum perbaikan, folder `api/` berisi 14 file handler yang masing-masing dihitung sebagai function.

## Perubahan

- Lima endpoint gambar digabung di satu function: `api/image.js`.
- Implementasi handler lama dipindahkan ke `server/apiHandlers/image/` agar tidak dihitung sebagai function terpisah.
- `vercel.json` menambahkan rewrite agar URL lama tetap berlaku:
  - `/api/image/generate`
  - `/api/image/huggingface`
  - `/api/image/nexrouter`
  - `/api/image/poll`
  - `/api/image/providers`
- Sembilan endpoint Nexabot tetap dipertahankan tanpa perubahan.
- Jumlah function pada folder `api/` menjadi 10, di bawah batas Hobby 12.
- Tidak ada perubahan pada Supabase, tabel, kredensial, atau alur frontend.

## File lama yang WAJIB dihapus dari repository

Hapus kelima file ini setelah file baru ditambahkan:

- `api/image/generate.js`
- `api/image/huggingface.js`
- `api/image/nexrouter.js`
- `api/image/poll.js`
- `api/image/providers.js`

Folder `api/image/` lama akan kosong dan boleh dihapus. Jangan menghapus `api/image.js` yang baru.

## File baru / pengganti

Tambahkan:

- `api/image.js`
- `server/apiHandlers/image/generate.js`
- `server/apiHandlers/image/huggingface.js`
- `server/apiHandlers/image/nexrouter.js`
- `server/apiHandlers/image/poll.js`
- `server/apiHandlers/image/providers.js`

Ganti `vercel.json` dengan versi pada paket ini.

## Cara memasang ke GitHub

1. Buka repository `mujahiid007-mujaprime/MUJABOT` pada branch `main`.
2. Tambahkan enam file baru di atas dengan struktur folder yang sama.
3. Ganti `vercel.json` dengan file dari paket.
4. Hapus lima file lama yang tercantum pada bagian WAJIB di atas.
5. Commit perubahan ke branch `main`.
6. Vercel akan membuat deployment baru otomatis. Tunggu sampai status menjadi `Ready`.

Jangan hanya menekan Redeploy pada commit lama, karena commit lama masih berisi 14 function dan akan gagal dengan alasan yang sama.

## Verifikasi

- Jumlah file JavaScript di dalam `api/`: 10.
- Pemeriksaan sintaks JavaScript: lulus.
- Uji dispatch endpoint image (405/400/200/404 sesuai metode dan parameter): lulus.
- Build Vite lokal belum dijalankan karena instalasi dependensi lokal mengalami timeout. Pada deployment sebelumnya, log Vercel menunjukkan `vite build` berhasil; kegagalan terjadi setelah build selesai, saat tahap `patchBuild`.
