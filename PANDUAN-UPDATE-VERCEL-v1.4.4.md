# Panduan Update MUJABOT v1.4.4 ke GitHub dan Vercel

## Penting: deployment produksi belum otomatis berubah

ZIP ini adalah source code yang sudah diperbaiki. Website Vercel baru memakai perbaikan setelah file di dalam folder proyek dimasukkan ke repository GitHub yang terhubung.

## Langkah update

1. Unduh dan ekstrak ZIP `MUJABOT-FIX-VIDEO-POSE-v1.4.4.zip`.
2. Buka repository GitHub `mujahiid007-mujaprime/MUJABOT`, branch `main`.
3. Upload **isi folder `MUJABOT-main`** ke root repository. Jangan upload file ZIP sebagai satu file, dan jangan membuat folder `MUJABOT-main/MUJABOT-main`.
4. Timpa file lama dengan file baru, terutama:
   - `package.json`
   - `src/App.jsx`
   - `src/lib/imageProviders.js`
   - `src/lib/gemini.js`
   - `README.md`
   - `project-info.json`
5. Commit perubahan ke branch `main`.
6. Vercel akan memulai deployment otomatis. Tunggu sampai status deployment `Ready`.
7. Buka website dan lakukan hard refresh (`Ctrl + Shift + R`). Footer aplikasi harus menunjukkan `v1.4.4`.

## Yang diperbaiki

- Modul video sekarang mengimpor helper kompresi secara eksplisit dari `src/lib/imageProviders.js`, menggunakan alias `compressReferenceImageForVideo`.
- Studio Pose dan Generate Video memakai helper kompresi gambar referensi yang sama.
- Kompresi JPEG menjaga payload di bawah 1,4 juta karakter, sesuai batas server MUJABOT.
- Instruksi perencanaan pose dibuat lebih netral dan profesional. Nexabot tetap dapat menolak gambar atau prompt melalui filter keselamatannya.

## Jika error video masih muncul

Jika footer sudah `v1.4.4` tetapi browser masih menampilkan `compressReferenceImage is not defined`, kirim screenshot Console browser (F12 → Console) dan URL deployment yang sedang dibuka. Error tersebut tidak seharusnya muncul dari source v1.4.4.

## Catatan Studio Pose

Pesan `Image was blocked by the safety filter` berasal dari layanan model Nexabot. MUJABOT tidak dapat mematikan atau melewati filter tersebut. Gunakan prompt netral, pakaian sopan, dan pose katalog/editorial; jika tetap diblokir, coba provider/model lain atau gambar referensi lain.
