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
