import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));

// Baca file .env (tanpa pustaka tambahan)
const envFile = path.join(DIR, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

const KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.MODEL_SUARA || 'gemini-3.8-flash-tts';
const API = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta';
const PORT = Number(process.env.PORT || 3000);
const BATAS_PENGGUNA = Number(process.env.BATAS_PER_PENGGUNA || 15000);
const BATAS_TOTAL = Number(process.env.BATAS_TOTAL || 100000);
// Di Vercel, x-real-ip diisi oleh Vercel sendiri
const HEADER_IP = (process.env.HEADER_IP || (process.env.VERCEL ? 'x-real-ip' : '')).toLowerCase();
const MAKS = 5000;

// Hanya suara bawaan Google (bukan tiruan orang nyata).
// Kelompok umur adalah karakter suara + gaya bicara, bukan rekaman orang seusia itu.
// Suara anak-anak tidak tersedia, jadi tidak ditampilkan.
const DASAR = 'Penutur asli bahasa Indonesia dengan logat Indonesia yang wajar, santai, tidak terburu-buru, ada jeda alami.';
const SUARA = [
  { id: 'pria', nama: 'Pria dewasa', voice: 'Charon', gaya: 'Suara pria dewasa yang jelas dan hangat.' },
  { id: 'wanita', nama: 'Wanita dewasa', voice: 'Kore', gaya: 'Suara wanita dewasa yang jelas dan ramah.' },
  { id: 'pemuda', nama: 'Anak muda (pria)', voice: 'Puck', gaya: 'Suara pemuda yang ceria dan ringan.' },
  { id: 'pemudi', nama: 'Anak muda (wanita)', voice: 'Leda', gaya: 'Suara perempuan muda yang ceria dan ringan.' },
  { id: 'bapak', nama: 'Bapak pendongeng', voice: 'Algieba', gaya: 'Suara bapak-bapak yang sedang mendongeng dengan lembut dan penuh perasaan.' },
  { id: 'ibu', nama: 'Ibu pendongeng', voice: 'Vindemiatrix', gaya: 'Suara ibu yang sedang mendongeng dengan lembut dan penuh perasaan.' },
];

class Gagal extends Error {
  constructor(status, pesan) { super(pesan); this.status = status; }
}

// ---------- Batas pemakaian (tersimpan di memori, kembali nol jika server dimulai ulang) ----------
let hari = '';
let total = 0;
const perIp = new Map();
const tanggalJakarta = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
function segarkan() {
  const t = tanggalJakarta();
  if (t !== hari) { hari = t; total = 0; perIp.clear(); }
}
function pesanJatah(ip, n) {
  segarkan();
  const dipakai = perIp.get(ip) || 0;
  if (dipakai + n > BATAS_PENGGUNA)
    throw new Gagal(429, `Jatah harian Anda tidak cukup. Sisa ${BATAS_PENGGUNA - dipakai} karakter, naskah ini ${n}.`);
  if (total + n > BATAS_TOTAL)
    throw new Gagal(429, 'Jatah harian website ini sudah habis. Silakan coba lagi besok.');
  perIp.set(ip, dipakai + n);
  total += n;
  const hariPesan = hari;
  return () => { // kembalikan jatah jika gagal total
    if (hari !== hariPesan) return;
    perIp.set(ip, (perIp.get(ip) || 0) - n);
    total -= n;
  };
}
const sisa = (ip) => { segarkan(); return Math.max(0, Math.min(BATAS_PENGGUNA - (perIp.get(ip) || 0), BATAS_TOTAL - total)); };

// ---------- Pembuatan suara ----------
// Naskah panjang dipotong per kalimat agar tiap permintaan tidak terlalu besar
export function potong(teks, maks = 1500) {
  const kalimat = teks.match(/[^.!?\n]+[.!?]*[\s]*|[.!?\n]+\s*/g) || [teks];
  const hasil = [];
  let buf = '';
  for (let k of kalimat) {
    if (buf && buf.length + k.length > maks) { hasil.push(buf.trim()); buf = ''; }
    while (k.length > maks) {
      let i = k.lastIndexOf(' ', maks);
      if (i <= 0) i = maks;
      hasil.push(k.slice(0, i).trim());
      k = k.slice(i);
    }
    buf += k;
  }
  if (buf.trim()) hasil.push(buf.trim());
  return hasil.filter(Boolean);
}

// Ambil data suara mentah (PCM 24 kHz mono 16-bit) dari WAV atau PCM
function keMentah(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return buf;
  let p = 12;
  while (p + 8 <= buf.length) {
    const ukuran = buf.readUInt32LE(p + 4);
    if (buf.toString('ascii', p, p + 4) === 'data') return buf.subarray(p + 8, p + 8 + ukuran);
    p += 8 + ukuran + (ukuran % 2);
  }
  throw new Gagal(502, 'Berkas suara dari Google rusak. Silakan coba lagi.');
}

function keWav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function panggilGoogle(teks, suara, ulang = true) {
  let r, data;
  try {
    r = await fetch(`${API}/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: teks, speechMetadata: { style: `${DASAR} ${suara.gaya}` } }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: suara.voice } } },
        },
      }),
      signal: AbortSignal.timeout(180000),
    });
    data = await r.json().catch(() => ({}));
  } catch (e) {
    console.error('Koneksi ke Google gagal:', e.message);
    throw new Gagal(502, 'Server tidak bisa menghubungi layanan suara. Coba lagi sebentar.');
  }
  if (!r.ok) {
    console.error('Google menjawab', r.status, data?.error?.message);
    if (r.status >= 500 && ulang) return panggilGoogle(teks, suara, false);
    if (r.status === 429) throw new Gagal(429, 'Jatah layanan Google sedang habis atau terlalu banyak permintaan. Tunggu 1 menit, atau coba besok.');
    if (r.status === 401 || r.status === 403 || /api key/i.test(data?.error?.message || ''))
      throw new Gagal(500, 'Kunci API salah atau belum aktif. Pemilik website perlu memeriksanya.');
    throw new Gagal(502, `Layanan suara sedang bermasalah (kode ${r.status}). Coba lagi.`);
  }
  const b64 = data?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
  if (!b64) throw new Gagal(502, 'Google tidak mengirim suara. Coba ubah sedikit kalimatnya, lalu buat lagi.');
  return keMentah(Buffer.from(b64, 'base64'));
}

async function buatSuara(teks, suara) {
  const jeda = Buffer.alloc(48000 * 0.4); // 0,4 detik hening antar potongan
  const bagian = [];
  for (const t of potong(teks)) {
    if (bagian.length) bagian.push(jeda);
    bagian.push(await panggilGoogle(t, suara));
  }
  return keWav(Buffer.concat(bagian));
}

// Contoh suara dibuat sekali lalu disimpan, supaya tidak membayar berulang
const contoh = new Map();
function ambilContoh(suara) {
  if (!contoh.has(suara.id)) {
    const p = buatSuara('Halo, apa kabar? Ini contoh suara saya. Semoga cocok untuk ceritamu, ya.', suara);
    p.catch(() => contoh.delete(suara.id));
    contoh.set(suara.id, p);
  }
  return contoh.get(suara.id);
}

// ---------- Server ----------
const HALAMAN = {
  '/': ['public/index.html', 'text/html'],
  '/style.css': ['public/style.css', 'text/css'],
  '/manifest.webmanifest': ['public/manifest.webmanifest', 'application/manifest+json'],
  '/ikon-192.png': ['public/ikon-192.png', 'image/png'],
  '/ikon-512.png': ['public/ikon-512.png', 'image/png'],
  '/app.js': ['public/app.js', 'text/javascript'],
  '/lame.js': ['node_modules/@breezystack/lamejs/dist/lamejs.iife.js', 'text/javascript'],
};

function kirim(res, status, tipe, isi, tambahan = {}) {
  res.writeHead(status, { 'content-type': tipe.startsWith('image/') || tipe.startsWith('audio/') ? tipe : `${tipe}; charset=utf-8`, 'x-content-type-options': 'nosniff', ...tambahan });
  // Dikirim bertahap: Vercel membatasi 4,5 MB untuk jawaban yang dikirim sekaligus
  for (let i = 0; i < isi.length; i += 65536) res.write(isi.slice(i, i + 65536));
  res.end();
}
const json = (res, status, obj) => kirim(res, status, 'application/json', JSON.stringify(obj));
const ipDari = (req) => (HEADER_IP && req.headers[HEADER_IP]) || req.socket.remoteAddress || '?';

async function bacaJson(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Gagal(415, 'Format permintaan salah.');
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body; // sudah dibaca Vercel
  const potongan = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > 40000) throw new Gagal(413, 'Naskah terlalu besar.');
    potongan.push(c);
  }
  try { return JSON.parse(Buffer.concat(potongan).toString('utf8')) || {}; }
  catch { throw new Gagal(400, 'Format permintaan salah.'); }
}

const sibuk = new Set(); // satu pembuatan per pengunjung dalam satu waktu

export async function handler(req, res) {
  const { pathname } = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && HALAMAN[pathname]) {
      const [file, tipe] = HALAMAN[pathname];
      return kirim(res, 200, tipe, await readFile(path.join(DIR, file)));
    }
    if (req.method === 'GET' && pathname === '/api/info') {
      return json(res, 200, { suara: SUARA.map(({ id, nama }) => ({ id, nama })), maks: MAKS, sisa: sisa(ipDari(req)), siap: Boolean(KEY) });
    }
    if (!KEY && pathname.startsWith('/api/')) throw new Gagal(500, 'Kunci API belum dipasang di server.');

    if (req.method === 'GET' && pathname.startsWith('/api/contoh/')) {
      const suara = SUARA.find((s) => s.id === pathname.slice('/api/contoh/'.length));
      if (!suara) throw new Gagal(404, 'Suara tidak ditemukan.');
      return kirim(res, 200, 'audio/wav', await ambilContoh(suara));
    }
    if (req.method === 'POST' && pathname === '/api/suara') {
      const body = await bacaJson(req);
      const teks = typeof body.teks === 'string' ? body.teks.trim() : '';
      const suara = SUARA.find((s) => s.id === body.suara);
      if (!teks) throw new Gagal(400, 'Naskah masih kosong.');
      if (teks.length > MAKS) throw new Gagal(400, `Naskah maksimal ${MAKS} karakter.`);
      if (!suara) throw new Gagal(400, 'Pilih suara dulu.');
      const ip = ipDari(req);
      if (sibuk.has(ip)) throw new Gagal(429, 'Tunggu sampai suara sebelumnya selesai dibuat.');
      const batal = pesanJatah(ip, teks.length);
      sibuk.add(ip);
      try {
        const wav = await buatSuara(teks, suara);
        return kirim(res, 200, 'audio/wav', wav, { 'x-sisa': String(sisa(ip)) });
      } catch (e) {
        batal();
        throw e;
      } finally {
        sibuk.delete(ip);
      }
    }
    throw new Gagal(404, 'Halaman tidak ditemukan.');
  } catch (e) {
    if (!(e instanceof Gagal)) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { pesan: e instanceof Gagal ? e.message : 'Terjadi kesalahan di server.' });
  }
}

if (!process.env.VERCEL) {
  http.createServer(handler).listen(PORT, () => console.log(`SuaraKita berjalan di http://localhost:${PORT}${KEY ? '' : '  (GEMINI_API_KEY belum diisi!)'}`));
}
