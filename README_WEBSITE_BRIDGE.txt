ORIVELA V5.0 BOT + WEBSITE V1.6 (STAGING)

1. Stop server BOT LAMA (bukan server website). Backup wa/orivela-main-fixed.js.
2. Extract ZIP di root bot lama, overwrite hanya file wa/orivela-main-fixed.js; tambahkan wa/orivela-bridge.cjs dan wa/website-bridge.json. Tidak perlu npm install.
3. Website /admin > WA Notifications: generate token jika belum punya. Jangan rotate jika token sudah dipakai worker lain.
4. Edit wa/website-bridge.json: enabled true, token token website, adminTestGroup ID grup privat pengujian (@g.us). receiptTestGroup boleh kosong agar struk demo menuju grup uji yang sama. Bisa juga isi ID grup privat pengujian lain. ID grup admin lama dapat dilihat di wa/config.json (adminGroupId), gunakan hanya jika memang grup privat untuk uji. Jangan pakai grup Store/Luckyverse atau Channel publik. Jangan bagikan token atau file config; file berada di hosting bot, bukan public website. Alternatif: simpan token di environment WA_BRIDGE_TOKEN, biarkan token JSON kosong.
5. Start bot dengan startup lama (node index.js). Pastikan WA_ENABLED=true dalam konfigurasi lama. Tidak perlu pairing ulang.
6. Console: [WEBSITE BRIDGE] Started ... berarti worker mulai, bukan bukti terkirim. Lihat Last Poll / Last Ack di admin website. Buat order demo untuk memeriksa notifikasi di grup privat.

Bridge menggunakan socket yang sudah tersambung dan berhenti saat koneksi tutup. Satu worker saja; jangan menjalankan bridge kedua. File data/website-bridge-journal.json mengurangi pengiriman ganda, tetapi crash setelah pengiriman sebelum journal tersimpan masih dapat menyebabkan duplikasi. Ack adalah penerimaan oleh library, bukan bukti pesan telah dibaca.

Tidak mengubah fungsi bot lama, pairing, game, order WA maupun Discord. Sistem order lama masih aktif; sebelum peluncuran publik, nonaktifkan order lama dan arahkan buyer ke website. Website tetap staging; struk dikirim sebagai teks demo, bukan PNG/Channel publik. Belum diuji di hosting/WhatsApp nyata.
