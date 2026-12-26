# SuaraKita — Cara Menjalankan

## A. Ambil kunci API (sekali saja)
1. Buka https://aistudio.google.com lalu masuk dengan akun Google.
2. Pilih "Get API key" lalu "Create API key". Salin kuncinya.
3. Jangan kirim kunci ini ke siapa pun, termasuk lewat chat.

Selama proyek Google Anda TIDAK diberi kartu pembayaran, Anda memakai jatah gratis:
tidak ada tagihan, tetapi jumlah permintaan per menit dan per hari dibatasi.
Di jatah gratis, naskah bisa dipakai Google untuk memperbaiki produknya, jadi jangan tempel data pribadi.

## B. Jalankan di laptop
1. Pasang Node.js versi LTS dari https://nodejs.org
2. Ekstrak file zip.
3. Di folder `suara-kita`, salin `.env.example` menjadi `.env`.
   Buka `.env`, ganti `tempel-kunci-anda-di-sini` dengan kunci Anda.
4. Buka Terminal / Command Prompt di folder itu, lalu ketik:

       npm install
       npm start

5. Buka http://localhost:3000 di browser.

## C. Pasang online (Render)
1. Buat akun di https://github.com, buat repository baru (pilih Private).
2. Unggah isi folder `suara-kita` KECUALI `.env` dan `node_modules`.
   Pastikan folder `public` ikut terunggah (seret foldernya, bukan hanya isinya).
3. Buat akun di https://render.com → New → Web Service → hubungkan repository tadi.
4. Isi:
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Di bagian Environment, tambahkan:
   - `GEMINI_API_KEY` = kunci Anda
   - `HEADER_IP` = `cf-connecting-ip`
6. Tekan Deploy. Setelah selesai, Anda mendapat alamat website (…onrender.com).

Paket gratis Render akan "tidur" kalau lama tidak dipakai, jadi pembukaan pertama agak lambat.

## Pasang online tanpa kartu (Vercel)
1. Buka https://vercel.com/new dan masuk dengan GitHub.
2. Pilih (Import) repository `suara-kita`.
3. Di Environment Variables, tambahkan `GEMINI_API_KEY` = kunci Anda.
4. Tekan Deploy.

Paket Hobby Vercel hanya untuk pemakaian pribadi, bukan komersial.
Satu kali pembuatan suara maksimal 5 menit; kalau gagal karena terlalu lama, pecah naskahnya.
Di Vercel, hitungan batas harian bisa kembali nol sewaktu-waktu, jadi jangan diandalkan untuk menahan biaya.

## Pasang di layar utama HP
- Android (Chrome): buka alamat website → menu titik tiga → "Tambahkan ke layar utama".
- iPhone (Safari): tombol Bagikan → "Tambah ke Layar Utama".

## D. Mengatur biaya
- `BATAS_PER_PENGGUNA` : karakter per pengunjung per hari (bawaan 15.000).
- `BATAS_TOTAL` : karakter seluruh website per hari (bawaan 100.000).
- Hitungan batas disimpan di memori, jadi kembali nol kalau server dimulai ulang.
  Sebelum mengaktifkan pembayaran, pasang juga batas/peringatan anggaran di Google.
- Ingin lebih murah: isi `MODEL_SUARA=gemini-3.8-flash-lite-tts`.

## E. Kalau gagal
| Pesan | Yang perlu dilakukan |
|---|---|
| Kunci API belum dipasang / salah | Periksa `.env` atau Environment di Render, lalu jalankan ulang |
| Jatah layanan Google habis | Tunggu 1 menit; kalau masih, coba besok |
| Kode 404 dari layanan suara | Nama model di `MODEL_SUARA` sudah berubah; cek daftar model di AI Studio |
