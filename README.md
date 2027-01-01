# Hacera Playground

Portal mini-game santai bertema kartun pastel untuk dimainkan bersama teman di satu layar, melawan Bot AI, atau mabar online lewat Room.

## Game Tersedia

- **Perang Titik** (`games/perang-titik/`)
  - Papan catur **7×7** (baris `A–G`, kolom `1–7`) untuk **2–4 pemain**.
  - **2–4 Pemain** mulai dari pojok searah jarum jam (`A1 → A7 → G7 → G1`), jadi 2 pemain dimulai berdekatan di `A1 & A7`.
  - Klik kotak milikmu untuk menambah `+1` titik; saat mencapai **4 titik**, kotak meledak dan menyebar 1 titik ke atas, bawah, kiri, dan kanan.
  - Titik lawan yang terkena ledakan langsung **dimakan (diambil alih)** (+1 titik) dan dapat memicu reaksi berantai.
  - Mendukung **Mode Lokal (Manusia / Bot AI)** dan **Mode Online (Room WebSocket)**.

- **EchoBlock** (`games/echoblock/`) — dibuat oleh ipan
  - Game latih telinga: pola nada diputar tanpa tampilan, pilih kartu piano-roll (SVG) yang cocok.
  - Skor berbasis risiko: pot ronde berkurang setiap kamu memutar ulang pertanyaan atau mendengar kartu.
  - **Mode Solo** (tanpa server) dan **Online Room** (hingga 8 pemain, server-authoritative: kunci jawaban baru dikirim saat reveal).
  - Synth Web Audio buatan sendiri (tanpa file audio): 3 timbre, vibrato LFO, drum, metronom.

- **Golf Rusuh** (`games/golf/`) — dibuat oleh ipan
  - Golf mini 3D untuk **2–6 pemain**: semua orang membidik diam-diam selama 20 detik. Setelah semua terkunci, kartu dan arah bidikan dibuka satu per satu, hitung mundur 3 detik, lalu semua bola meluncur dan bertabrakan bersamaan.
  - Sebelum pukulan pertama di tiap lubang, semua pemain diam-diam memilih tempat bola di area mulai. Tempatnya baru terlihat saat semua pilihan dibuka. Toko kartu bisa diisi ulang dengan koin (1, lalu 2, lalu 3 koin).
  - 11 dunia dengan 3 lubang, mekanik, musik, dan kejadian besar masing-masing. Satu permainan memakai 2 dunia (6 lubang), atau 1 dunia untuk main cepat.
  - 13 kartu untuk mengacaukan ronde, misalnya Tukar, Bom, Rantai, dan Kentut. Kartu dibeli di toko dengan koin.
  - Reaksi cepat tanpa mengetik: emoji, kalimat pendek, dan lempar sandal ke bola lawan. Bot juga ikut bereaksi. Daftarnya ada di `emotes.js`.
  - **Lawan Bot** (tanpa server) dan **Online Room** (server mensimulasikan tiap ronde satu kali, client hanya memutar ulang). Keduanya memakai logika room yang sama di `room.js`.
  - Three.js disimpan di `games/golf/vendor/`. Sumber dan lisensi semua aset ada di `games/golf/ASSETS.md`.
  - Tes online lokal: jalankan `wrangler dev`, lalu buka `http://localhost:3000/games/golf/?server=http://127.0.0.1:8787`. Alamat itu tersimpan di localStorage browser.
  - Tes dari HP di Wi-Fi yang sama: jalankan `npx serve .` di root dan `npx wrangler dev --ip 0.0.0.0` di `worker/`, lalu buka `http://<IP-komputer>:3000/games/golf/?server=http://<IP-komputer>:8787`. Main lawan bot tidak butuh Worker.
  - **Menambah dunia baru:**
    1. Buat folder `games/golf/worlds/<id>/`. Tulis `course.js`: data murni untuk 3 lubang (lantai, dinding, mekanik, koin, kejadian). Semua elemen dijelaskan di awal `games/golf/kit.js`.
    2. Tulis `visual.js`: langit, cahaya, bahan, pemandangan, dan musik. Contoh terbaik: `worlds/gunung/`.
    3. Tambahkan `art.webp` (720×1280, layar muat) dan `games/golf/thumbs/<id>.webp` (300×400, pemilih dunia) dari screenshot game.
    4. Daftarkan dunia di `worlds/index.js` (nama, tip, warna, ukuran file) dan `worlds/all-courses.js` (data untuk Worker dan tes).
    5. Jalankan `npm test`. Tes memeriksa ukuran file, rute ke lubang, jebakan, dan apakah bot bisa menyelesaikan tiap lubang.
    6. Deploy ulang Worker, karena server juga memakai data lubang.

- **Mahjong Kampung** (`games/mahjong/`) — dibuat oleh ipan
  - Mahjong gaya Hong Kong di pos ronda 3D untuk **4 kursi**: main lawan 3 bot, atau online sampai 4 orang. Kursi kosong diisi bot.
  - Dua mode:
    - **Santai** (*chicken hand*): semua susunan lengkap menang (4 set + 1 pasang, atau 7 pasang), tanpa syarat minimal. Pemenang ronde dapat 1 poin. Match berjalan terus sampai host mengakhirinya.
    - **Kompetitif** (Peraturan Poin 108 PB ORAMA, Versi Kejuaraan 2026): ada joker, 35 kombinasi poin, skor × 8 untuk Zi-Mo atau × 6 dan × 1 untuk Hu, poin langsung untuk Kong, dan 8 ronde per match. Tingkat Pemula tanpa minimum, tingkat Lanjutan minimal 5 poin. Isi aturannya ada di `orama.js`, disusun dari [majiang.id](https://majiang.id/aturan/olahraga-orama/) dan [tilerank.id](https://tilerank.id/aturan/orama-108-tanpa-minimum). Game ini tidak berafiliasi dengan PB ORAMA.
  - Teman bisa menyusul di tengah match, dan kursi orang yang keluar dijaga bot.
  - **Aturan meja** di lobby online, diatur host: waktu giliran dan waktu ambil buangan (bisa tanpa batas), panjang match mode Santai, serta boleh tidaknya saran ubin, kabar "Tinggal 1 ubin!", dan reaksi. Daftarnya ada di `RULES` (`room.js`).
  - Bantuan pemula: tutorial 4 adegan, angka di pojok ubin, tombol untuk mengurutkan ubin, kabar "Tinggal 1 ubin!", dan saran ubin untuk dibuang. Semua bisa dimatikan.
  - 7 bot pemain bola yang sama seperti di Golf Rusuh, masing-masing dengan gaya main sendiri (`bots.js`). Reaksi cepat ada di `emotes.js`.
  - File: `engine.js` (aturan dasar), `orama.js` (poin mode kompetitif), `bots.js`, `room.js` (satu logika room untuk Worker dan solo), `solo-worker.js`, `tiles/` (gambar jadi untuk 42 ubin, dengan dan tanpa angka pojok), `faces.js` (letak tiap ubin di gambar itu), `scene.js` (pos ronda dan ayam), `tiles.js` (ubin 3D), `view.js` (meja 3D), `audio.js`, `game.js`, `tutorial.js`. Three.js dipakai dari `games/golf/vendor/`. Tampilannya memakai toolkit render Golf Rusuh (`games/golf/render/`). Bahan kayu, bambu, dan kain, lampu, cangkir, dan pisang berasal dari Poly Haven (CC0). Daftar sumbernya ada di `ASSETS.md`.
  - Server menentukan semuanya. Client hanya menerima jumlah ubin lawan, bukan isinya (`viewFor` di `room.js`).
  - Tes online lokal: jalankan `npx wrangler dev` di `worker/`, lalu buka `http://localhost:3000/games/mahjong/?server=http://127.0.0.1:8787`.
  - Deploy ulang Worker supaya mode online bisa dipakai di server publik.

- **Lewat Tengah Malam** (`games/tengah-malam/`) — dibuat oleh ipan
  - Nyetir santai 3D dari kursi pengemudi di jalan tol malam hari. Tidak ada misi dan tidak ada game over. Pilih **mobil** atau **motor** yang bisa selap-selip.
  - Lalu lintas ramai lancar, hujan yang datang dan pergi, jalan layang, dan terowongan. Jalannya berulang setiap 8 km.
  - Radio dengan 3 stasiun (lo-fi, synthwave, ambient), file musik dari perangkat, atau link ke playlist Spotify yang dibuka di aplikasi Spotify.
  - Laptop: `W/S` gas dan rem, `A/D` belok, `C` cruise control, `R` ganti radio, `Esc` jeda. HP: miringkan HP atau sentuh layar. Sensor kemiringan hanya jalan lewat HTTPS.
  - Aturan game ada di `engine.js`, gambar 3D di `scene.js`, suara kendaraan di `sound.js`, dan lagu di `songs.js`.
  - Memakai Three.js, modul render, dan instrumen musik dari Golf Rusuh. Kalau mengubah `games/golf/render/` atau `games/golf/audio.js`, coba game ini juga. Sumber dan lisensi aset ada di `games/tengah-malam/ASSETS.md`.

## Struktur Proyek

```text
Hacera-Playground/
├── index.html                  # Dashboard utama Hacera Playground
├── shared/
│   ├── theme.css               # Tema kartun pastel & komponen UI bersama
│   ├── audio.js                # Efek suara Web Audio API + toggle mute
│   ├── config.js               # Konfigurasi URL Worker & identitas pemain
│   └── network.js              # Klien WebSocket untuk room online
├── games/
│   └── perang-titik/
│       ├── index.html          # Halaman game Perang Titik
│       ├── style.css           # Styling papan 7x7 & animasi titik
│       ├── engine.js           # Rule engine murni & Bot AI (dipakai client, test, & server)
│       └── game.js             # UI controller Lokal & Online
├── worker/
│   ├── wrangler.toml           # Konfigurasi Cloudflare Worker + Durable Object (SQLite free tier)
│   ├── package.json
│   └── src/
│       ├── room-logic.js       # Logika state lobby & sinkronisasi match room
│       └── index.js            # Worker + GameRoomDurableObject (WebSocket Hibernation)
└── tests/
    ├── engine.test.js          # Unit test aturan Perang Titik
    └── room-logic.test.js      # Unit test logika room multiplayer
```

## Menjalankan Secara Lokal

1. **Jalankan Unit Test**
   ```bash
   npm test
   ```
2. **Jalankan Frontend Statis** (dari root repo):
   ```bash
   npx serve .
   ```
   Lalu buka `http://localhost:3000`.
3. **Jalankan Server Online Room (Opsional untuk tes multiplayer lokal)**:
   ```bash
   cd worker
   npm install
   npx wrangler dev
   ```
   Frontend di `localhost` otomatis terhubung ke `http://127.0.0.1:8787`.

## Deploy Gratis ke Cloudflare (Pages + Workers Durable Objects)

1. **Push repo ke GitHub** (tanpa autocommit — lakukan commit/push manual saat siap).
2. **Deploy Backend Room (Cloudflare Worker + Durable Object)**:
   ```bash
   cd worker
   npm install
   npx wrangler login
   npx wrangler deploy
   ```
   Catat URL Worker yang muncul (mis. `https://hacera-playground-rooms.<subdomain>.workers.dev`).
   *(Menggunakan `new_sqlite_classes` & WebSocket Hibernation sehingga berjalan di Cloudflare Workers Free Plan.)*
3. **Hubungkan URL Worker ke Frontend**:
   - Isi `DEFAULT_WORKER_URL` di `shared/config.js` dengan URL Worker Anda, **atau** tempel langsung lewat menu **⚙️ Alamat Server Cloudflare Worker** di halaman game.
4. **Deploy Frontend ke Cloudflare Pages**:
   - Buka Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
   - Pilih repo GitHub ini, biarkan **Build command** kosong, dan **Build output directory** = `/` (root).
   - Klik **Save and Deploy**.
