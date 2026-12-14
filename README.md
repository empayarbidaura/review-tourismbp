# review.tourismbp.com

Halaman tempahan Paid Review Tourism Batu Pahat.

- `index.html` — halaman di review.tourismbp.com. Ia memaparkan web app Google Apps Script (Code.gs) secara penuh skrin dan meneruskan pautan peringatan H-2 (`?kod=…&t=…&a=…`).
- `.htaccess` — paksa HTTPS dan header keselamatan (Plesk/Apache).

## Aliran deploy
GitHub (repo ini) → Plesk Git (Exabytes) tarik secara automatik → `httpdocs` subdomain review.tourismbp.com.

Kod Apps Script (Code.gs) tidak disimpan dalam repo public ini; salinannya ada dalam folder Drive "TourismBP Sistem Booking". Kemas kini Code.gs: tampal dalam projek Apps Script (akaun mtsqairy@gmail.com) → Deploy → Manage deployments → New version. Pautan web app kekal sama, jadi `index.html` tak perlu diubah.
