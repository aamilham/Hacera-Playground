// Bank kata Tebak Gambar Kilat. Huruf kecil, mudah digambar. Dipisah koma.
export const WORDS = [...new Set(`
kucing, anjing, ayam, bebek, sapi, kambing, kuda, gajah, jerapah, singa, harimau, monyet, ular, buaya, kura-kura,
kelinci, tikus, katak, ikan, hiu, paus, lumba-lumba, kepiting, udang, cumi, gurita, kupu-kupu, lebah, semut, laba-laba,
burung, elang, pinguin, kelelawar, siput, bunglon,
apel, pisang, jeruk, semangka, nanas, anggur, mangga, durian, stroberi, kelapa, jagung, wortel, tomat, cabai,
nasi goreng, bakso, sate, mie, roti, pizza, burger, es krim, kue, permen, cokelat, kopi, teh, susu, telur,
rumah, pintu, jendela, atap, tangga, kursi, meja, kasur, lemari, lampu, kipas, kulkas, televisi, jam, cermin, payung,
sepeda, motor, mobil, bus, kereta, pesawat, kapal, helikopter, roket, perahu, becak, truk,
matahari, bulan, bintang, awan, hujan, pelangi, petir, gunung, pantai, pulau, pohon, bunga, daun, api, salju,
buku, pensil, tas, sepatu, topi, kacamata, kaos, celana, jaket, kunci, gunting, palu, kamera, telepon, laptop,
gitar, piano, drum, bola, raket, layang-layang, balon, boneka, robot, hantu, naga, putri, raja,
mata, hidung, telinga, mulut, tangan, kaki, jantung, gigi, rambut,
sendok, garpu, piring, gelas, botol, sapu, ember, sabun, sikat gigi, handuk,
dokter, polisi, koki, petani, astronot, pelukis, penyanyi, pemadam kebakaran,
jembatan, menara, candi, masjid, sekolah, rumah sakit, pasar, bendera
`.split(',').map((w) => w.trim()).filter(Boolean))];
