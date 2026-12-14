# review.tourismbp.com

Sistem tempahan Paid Review Tourism Batu Pahat: halaman pelanggan + Sistem Admin, dalam satu aplikasi PHP.

- **Keperluan:** PHP 7.4 atau lebih baharu dengan PDO SQLite (ada pada hampir semua hosting). Tiada pangkalan data MySQL, tiada pakej luar.
- **Halaman pelanggan:** `/` · **Admin:** `/admin` (log masuk ID + kata laluan).
- **Data:** satu fail SQLite + folder resit, disimpan di luar folder web (`../tbp-data/`) jika boleh, atau `./data/` (disekat oleh .htaccess). Folder data **tidak** masuk GitHub.

## Pindah ke server lain
1. Salin semua fail repo ini ke folder web baharu (atau sambung Git).
2. Salin folder data (`tbp-data/`) ke sebelah folder web baharu, **atau** dalam Admin → ⚙ Akaun → Muat turun backup, kemudian di server baharu → Pulihkan dari backup.
3. Siap. Tiada tetapan lain.

## Persediaan kali pertama
Buka `/admin`. Masukkan kod dalam fail `kod-persediaan.txt` (dalam folder data), pilih ID pengguna dan kata laluan.

## Struktur
- `index.php` halaman tempahan · `api.php` hantar tempahan / maklum balas H-2 · `invois.php` invois
- `admin/` log masuk, API admin, resit
- `app/` kod dalaman (lib.php, templat halaman) — disekat dari web
