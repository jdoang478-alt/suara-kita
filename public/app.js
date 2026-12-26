const $ = (id) => document.getElementById(id);
const angka = (n) => n.toLocaleString('id-ID');
const simpan = { baca: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  tulis: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// Tema
const gelapBawaan = matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.tema = simpan.baca('tema') || (gelapBawaan ? 'gelap' : 'terang');
$('tema').onclick = () => {
  const t = document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap';
  document.documentElement.dataset.tema = t;
  simpan.tulis('tema', t);
};

// Penghitung karakter dan durasi (kira-kira 14 karakter per detik)
function hitung() {
  const n = $('naskah').value.length;
  const d = Math.round(n / 14);
  $('jumlah').textContent = `${angka(n)} / 5.000 karakter`;
  $('durasi').textContent = `Perkiraan durasi: ${d >= 60 ? `${Math.floor(d / 60)} menit ` : ''}${d % 60} detik`;
}
$('naskah').value = simpan.baca('naskah') || '';
$('naskah').oninput = () => { simpan.tulis('naskah', $('naskah').value); hitung(); };
hitung();

function tampilPesan(teks) { $('pesan').textContent = teks || ''; $('pesan').hidden = !teks; }
function tampilSisa(n) { $('sisa').textContent = `Sisa jatah hari ini: ${angka(n)} karakter`; }

async function ambilAudio(url, opsi) {
  let r;
  try { r = await fetch(url, opsi); }
  catch { throw new Error('Tidak bisa terhubung ke server. Periksa internet Anda.'); }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.pesan || `Gagal membuat suara (kode ${r.status}).`);
  }
  return { blob: await r.blob(), sisa: r.headers.get('x-sisa') };
}

const contoh = new Map();
function putarContoh(url) {
  const p = $('pemutar-contoh');
  p.src = url;
  return p.play().catch(() => { throw new Error('Contoh sudah siap. Tekan sekali lagi untuk memutar.'); });
}

async function dengarContoh(id, tombol) {
  tampilPesan();
  // iPhone hanya mau memutar langsung saat disentuh, jadi contoh yang sudah diambil disimpan
  if (contoh.has(id)) return putarContoh(contoh.get(id)).catch((e) => tampilPesan(e.message));
  tombol.disabled = true;
  tombol.textContent = 'Memuat…';
  try {
    const { blob } = await ambilAudio(`/api/contoh/${id}`);
    contoh.set(id, URL.createObjectURL(blob));
    await putarContoh(contoh.get(id));
  } catch (e) { tampilPesan(e.message); }
  tombol.disabled = false;
  tombol.textContent = 'Dengar Contoh';
}

(async () => {
  try {
    const info = await (await fetch('/api/info')).json();
    info.suara.forEach((s, i) => {
      const baris = document.createElement('div');
      baris.className = 'suara';
      const label = document.createElement('label');
      const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'suara', value: s.id, checked: i === 0 });
      label.append(radio, s.nama);
      const tombol = Object.assign(document.createElement('button'), { type: 'button', className: 'kecil', textContent: 'Dengar Contoh' });
      tombol.onclick = () => dengarContoh(s.id, tombol);
      baris.append(label, tombol);
      $('daftar').append(baris);
    });
    tampilSisa(info.sisa);
    if (!info.siap) tampilPesan('Kunci API belum dipasang di server. Lihat file PANDUAN.md.');
  } catch { tampilPesan('Tidak bisa memuat daftar suara. Muat ulang halaman ini.'); }
})();

let wavBlob = null;
let berkasMp3 = null; // disiapkan lebih dulu agar Bagikan dan Unduh langsung jalan di HP

async function siapkanMp3(blob) {
  berkasMp3 = null;
  $('bagikan').hidden = true;
  $('mp3').disabled = true;
  $('mp3').textContent = 'Menyiapkan MP3…';
  try {
    const mp3 = await keMp3(blob);
    if (blob !== wavBlob) return;
    berkasMp3 = new File([mp3], 'suara.mp3', { type: 'audio/mpeg' });
    $('bagikan').hidden = !navigator.canShare?.({ files: [berkasMp3] });
    $('mp3').disabled = false;
  } catch { tampilPesan('Gagal membuat MP3. Coba unduh WAV.'); }
  $('mp3').textContent = 'Unduh MP3';
}

$('bagikan').onclick = () => navigator.share({ files: [berkasMp3] })
  .catch((e) => { if (e.name !== 'AbortError') tampilPesan('Tidak bisa membagikan. Pakai Unduh MP3.'); });
$('tempel').onclick = async () => {
  try {
    const t = await navigator.clipboard.readText();
    $('naskah').value = ($('naskah').value + t).slice(0, 5000);
    $('naskah').oninput();
  } catch { tampilPesan('Tahan kotak naskah, lalu pilih Tempel.'); }
};
$('hapus').onclick = () => {
  if (!$('naskah').value || !confirm('Hapus semua naskah?')) return;
  $('naskah').value = '';
  $('naskah').oninput();
};

$('buat').onclick = async () => {
  const teks = $('naskah').value.trim();
  const suara = document.querySelector('input[name=suara]:checked')?.value;
  if (!teks) return tampilPesan('Naskah masih kosong.');
  tampilPesan();
  $('buat').disabled = true;
  $('buat').textContent = 'Sedang membuat suara… (naskah panjang bisa beberapa menit)';
  try {
    const hasil = await ambilAudio('/api/suara', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teks, suara }),
    });
    wavBlob = hasil.blob;
    URL.revokeObjectURL($('pemutar').src);
    $('pemutar').src = URL.createObjectURL(wavBlob);
    $('hasil').hidden = false;
    siapkanMp3(wavBlob);
    if (hasil.sisa !== null) tampilSisa(Number(hasil.sisa));
    $('hasil').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (e) { tampilPesan(e.message); }
  $('buat').disabled = false;
  $('buat').textContent = 'Buat Suara';
};

function unduh(blob, nama) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nama });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function keMp3(blob) {
  const pcm = new Int16Array(await blob.arrayBuffer(), 44);
  const enc = new lamejs.Mp3Encoder(1, 24000, 96);
  const potongan = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    potongan.push(enc.encodeBuffer(pcm.subarray(i, i + 1152)));
    if (i % (1152 * 500) === 0) await new Promise((r) => setTimeout(r)); // biar layar tidak macet
  }
  potongan.push(enc.flush());
  return new Blob(potongan, { type: 'audio/mpeg' });
}

$('wav').onclick = () => unduh(wavBlob, 'suara.wav');
$('mp3').onclick = () => unduh(berkasMp3, 'suara.mp3');
