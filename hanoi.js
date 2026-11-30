/* ===================================================
   TOWER OF HANOI — 3D VOXEL
   Pindahkan semua ring dari tiang kiri ke tiang kanan.
   Jumlah ring bisa dipilih 3 sampai 20, dengan
   statistik dan peringkat per jumlah ring.
   Warna mengikuti token tema supaya ikut Light, Sage,
   Forest, Dark, dan Dark Forest.
=================================================== */
(function () {
  "use strict";

  const MIN_RING = 3;
  const MAX_RING = 20;
  const KUNCI_LOKAL = "kelas73-hanoi-v1-";
  const PENYEGAR_PERINGKAT = 120 * 1000;

  const R = {
    user: null,
    viewOpen: false,
    ring: 5,
    state: null,
    selected: -1,
    anim: null,
    winShown: false,
    elapsedMs: 0,
    hint: null,
    hintTimer: 0,
    noticeTimer: 0,
    stats: { levels: {} },
    rankDocs: null,
    rankAt: 0,
    rankLoading: false,
    rankErr: "",
    board: null,
    layout: null,
    confetti: [],
    rafId: 0,
    lastTs: 0,
    palet: null,
    frame: 0,
    shakeTimer: 0,
    ditutupPada: 0,
  };

  let canvas = null;
  let ctx = null;
  let elStage = null;
  let elTime = null;
  let elMoves = null;
  let elStatus = null;
  let elRingInfo = null;
  let elRings = null;
  let elOver = null;
  let elOverIcon = null;
  let elOverTitle = null;
  let elOverSummary = null;
  let elOverNote = null;
  let elStats = null;
  let elStatsBadge = null;
  let elRank = null;
  let elRankRing = null;
  let elNotice = null;

  /* ================= UTIL ================= */

  function getCurrentUser() {
    try {
      return typeof currentUser !== "undefined" ? currentUser : null;
    } catch (err) {
      return null;
    }
  }

  function firestore() {
    try {
      if (typeof db !== "undefined" && db) return db;
    } catch (err) { /* db belum siap */ }
    try {
      if (window.firebase && typeof firebase.firestore === "function") return firebase.firestore();
    } catch (err) { /* firebase belum termuat */ }
    return null;
  }

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function namaSiswa(absen, cadangan) {
    const key = String(absen);
    try {
      const kustom = typeof window.gameProfilNama === "function" ? window.gameProfilNama(absen) : "";
      if (kustom) return kustom;
    } catch (err) { /* profil game belum ada */ }
    try {
      if (typeof accountsData !== "undefined" && accountsData[key]) {
        const akun = accountsData[key];
        const nama = akun.namaPanggilan || akun.namaLengkap;
        if (nama) return nama;
      }
    } catch (err) { /* bukan global */ }
    try {
      const siswa = (typeof dataSiswa !== "undefined" ? dataSiswa : []).find((s) => String(s.absen) === key);
      if (siswa) return siswa.namaPanggilan || siswa.namaLengkap || "Siswa " + key;
    } catch (err) { /* data belum termuat */ }
    return cadangan || "Siswa " + key;
  }

  function sfx(nama) {
    try {
      if (typeof SoundFX !== "undefined" && SoundFX && typeof SoundFX[nama] === "function") SoundFX[nama]();
    } catch (err) { /* audio diblokir browser */ }
  }

  function angka(n) {
    return Number(n || 0).toLocaleString("id-ID");
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function clampInt(v, min, max) {
    const n = Math.round(Number(v) || 0);
    return Math.min(max, Math.max(min, n));
  }

  function formatWaktu(ms) {
    const total = Math.max(0, Math.round(Number(ms) || 0));
    const jam = Math.floor(total / 3600000);
    const menit = Math.floor((total % 3600000) / 60000);
    const detik = Math.floor((total % 60000) / 1000);
    const sepersepuluh = Math.floor((total % 1000) / 100);
    if (jam > 0) return jam + ":" + pad(menit) + ":" + pad(detik);
    return pad(menit) + ":" + pad(detik) + "." + sepersepuluh;
  }

  function tampilNotice(teks) {
    if (!elNotice) return;
    elNotice.textContent = teks;
    elNotice.classList.add("is-on");
    clearTimeout(R.noticeTimer);
    R.noticeTimer = setTimeout(() => elNotice.classList.remove("is-on"), 3200);
  }

  /* ================= ENGINE ================= */

  function stateBaru(n) {
    const jumlah = Math.min(MAX_RING, Math.max(MIN_RING, Math.round(Number(n) || 5)));
    const pegs = [[], [], []];
    for (let i = jumlah; i >= 1; i--) pegs[0].push(i);
    return { n: jumlah, pegs, moves: 0, startedAt: 0, finished: false, undo: [] };
  }

  function top(peg) {
    return peg.length ? peg[peg.length - 1] : 0;
  }

  function langkahSah(state, dari, ke) {
    if (!state || dari === ke) return false;
    if (dari < 0 || dari > 2 || ke < 0 || ke > 2) return false;
    if (!state.pegs[dari].length) return false;
    const atasTujuan = top(state.pegs[ke]);
    return !atasTujuan || top(state.pegs[dari]) < atasTujuan;
  }

  function selesai(state) {
    return !!state && state.pegs[2].length === state.n;
  }

  function langkahMinimal(n) {
    return Math.pow(2, Math.round(Number(n) || 0)) - 1;
  }

  // Langkah pertama dari solusi terpendek menuju tiang kanan (indeks 2).
  function petunjuk(state) {
    if (!state || selesai(state)) return null;
    const pos = new Array(state.n + 1).fill(0);
    state.pegs.forEach((peg, p) => {
      peg.forEach((size) => { pos[size] = p; });
    });
    function cari(n, tujuan) {
      if (n <= 0) return null;
      if (pos[n] === tujuan) return cari(n - 1, tujuan);
      const lain = 3 - pos[n] - tujuan;
      return cari(n - 1, lain) || { from: pos[n], to: tujuan };
    }
    return cari(state.n, 2);
  }

  /* ================= STATISTIK ================= */

  function levelKosong() {
    return {
      wins: 0,
      totalMoves: 0,
      totalMs: 0,
      bestMoves: 0,
      bestRecordMs: 0,
      bestTimeMs: 0,
      updatedAt: 0,
    };
  }

  function normalLevel(raw) {
    const l = levelKosong();
    if (!raw || typeof raw !== "object") return l;
    l.wins = clampInt(raw.wins, 0, 1000000);
    l.totalMoves = clampInt(raw.totalMoves, 0, 1000000000);
    l.totalMs = clampInt(raw.totalMs, 0, 10000000000000);
    l.bestMoves = clampInt(raw.bestMoves, 0, 1000000);
    l.bestRecordMs = clampInt(raw.bestRecordMs, 0, 1000000000);
    l.bestTimeMs = clampInt(raw.bestTimeMs, 0, 1000000000);
    l.updatedAt = clampInt(raw.updatedAt, 0, 4000000000000000);
    return l;
  }

  function normalLevels(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (let n = MIN_RING; n <= MAX_RING; n++) {
      const key = String(n);
      if (raw[key] && typeof raw[key] === "object") out[key] = normalLevel(raw[key]);
    }
    return out;
  }

  function catatMenang(raw, moves, ms) {
    const l = normalLevel(raw);
    const langkah = clampInt(moves, 0, 1000000);
    const waktu = clampInt(ms, 0, 1000000000);
    l.wins += 1;
    l.totalMoves = Math.min(1000000000, l.totalMoves + langkah);
    l.totalMs = Math.min(10000000000000, l.totalMs + waktu);
    if (!l.bestMoves || langkah < l.bestMoves) {
      l.bestMoves = langkah;
      l.bestRecordMs = waktu;
    } else if (langkah === l.bestMoves && (!l.bestRecordMs || waktu < l.bestRecordMs)) {
      l.bestRecordMs = waktu;
    }
    if (!l.bestTimeMs || waktu < l.bestTimeMs) l.bestTimeMs = waktu;
    l.updatedAt = Date.now();
    return l;
  }

  function pilihRekor(a, b) {
    if (!a.bestMoves) return { bestMoves: b.bestMoves, bestRecordMs: b.bestRecordMs };
    if (!b.bestMoves) return { bestMoves: a.bestMoves, bestRecordMs: a.bestRecordMs };
    if (b.bestMoves < a.bestMoves) return { bestMoves: b.bestMoves, bestRecordMs: b.bestRecordMs };
    if (b.bestMoves === a.bestMoves && b.bestRecordMs &&
        (!a.bestRecordMs || b.bestRecordMs < a.bestRecordMs)) {
      return { bestMoves: b.bestMoves, bestRecordMs: b.bestRecordMs };
    }
    return { bestMoves: a.bestMoves, bestRecordMs: a.bestRecordMs };
  }

  function gabungLevel(a, b) {
    const x = normalLevel(a);
    const y = normalLevel(b);
    const rekor = pilihRekor(x, y);
    const waktu = x.bestTimeMs && y.bestTimeMs
      ? Math.min(x.bestTimeMs, y.bestTimeMs)
      : (x.bestTimeMs || y.bestTimeMs);
    return {
      wins: Math.max(x.wins, y.wins),
      totalMoves: Math.max(x.totalMoves, y.totalMoves),
      totalMs: Math.max(x.totalMs, y.totalMs),
      bestMoves: rekor.bestMoves,
      bestRecordMs: rekor.bestRecordMs,
      bestTimeMs: waktu,
      updatedAt: Math.max(x.updatedAt, y.updatedAt),
    };
  }

  function gabungLevels(a, b) {
    const out = normalLevels(a);
    const masuk = normalLevels(b);
    Object.keys(masuk).forEach((key) => {
      out[key] = out[key] ? gabungLevel(out[key], masuk[key]) : masuk[key];
    });
    return out;
  }

  function totalStatistik(levels) {
    const hasil = { wins: 0, bestRing: 0, totalMoves: 0, totalMs: 0, levels: 0 };
    Object.keys(levels || {}).forEach((key) => {
      const lv = normalLevel(levels[key]);
      if (lv.wins <= 0) return;
      hasil.wins += lv.wins;
      hasil.totalMoves += lv.totalMoves;
      hasil.totalMs += lv.totalMs;
      hasil.levels += 1;
      hasil.bestRing = Math.max(hasil.bestRing, Number(key));
    });
    return hasil;
  }

  function kunciLokal() {
    return KUNCI_LOKAL + (R.user ? String(R.user.absen) : "guest");
  }

  function muatLokal() {
    R.stats = { levels: {} };
    try {
      const raw = JSON.parse(localStorage.getItem(kunciLokal()) || "null");
      if (raw && raw.levels) R.stats.levels = normalLevels(raw.levels);
    } catch (err) { /* localStorage penuh / diblokir */ }
  }

  function simpanLokal() {
    try {
      localStorage.setItem(kunciLokal(), JSON.stringify({
        levels: R.stats.levels,
        updatedAt: Date.now(),
      }));
    } catch (err) { /* abaikan */ }
  }

  function levelSekarang() {
    return normalLevel(R.stats.levels[String(R.ring)]);
  }

  /* ================= FIRESTORE ================= */

  function simpanMenangFS(moves, ms) {
    if (!R.user) return;
    const fs = firestore();
    const absen = Number(R.user.absen);
    if (!fs || !absen) return;
    const ref = fs.collection("hanoi").doc(String(absen));
    const now = Date.now();
    const nama = String(namaSiswa(absen, R.user.namaPanggilan || R.user.namaLengkap || "Siswa")).slice(0, 60);
    const key = String(R.ring);

    function susun(lama) {
      const sumber = lama || {};
      const levels = normalLevels(sumber.levels);
      levels[key] = catatMenang(levels[key], moves, ms);
      return {
        absen,
        name: nama,
        levels,
        createdAt: Number(sumber.createdAt) || now,
        updatedAt: now,
      };
    }

    function beres(data) {
      const levels = normalLevels(data && data.levels);
      R.stats.levels = gabungLevels(R.stats.levels, levels);
      simpanLokal();
      renderStatistik();
      if (data && data.absen) {
        if (!R.rankDocs) R.rankDocs = {};
        R.rankDocs[String(data.absen)] = data;
        renderRank();
      }
    }

    if (typeof fs.runTransaction !== "function") {
      ref.get()
        .then((snap) => {
          const data = susun(snap && snap.exists ? snap.data() : null);
          return ref.set(data).then(() => data);
        })
        .then(beres)
        .catch(() => tampilNotice("Rekor tersimpan di perangkat. Sinkron ke akun gagal."));
      return;
    }

    fs.runTransaction((tx) => tx.get(ref).then((snap) => {
      const data = susun(snap && snap.exists ? snap.data() : null);
      tx.set(ref, data);
      return data;
    }))
      .then(beres)
      .catch(() => tampilNotice("Rekor tersimpan di perangkat. Sinkron ke akun gagal."));
  }

  function muatDariAkun() {
    if (!R.user || !R.viewOpen) return;
    const fs = firestore();
    if (!fs) return;
    fs.collection("hanoi").doc(String(R.user.absen)).get()
      .then((snap) => {
        if (!snap || !snap.exists) return;
        const d = snap.data() || {};
        R.stats.levels = gabungLevels(R.stats.levels, d.levels);
        simpanLokal();
        renderStatistik();
      })
      .catch(() => { /* offline: pakai data lokal */ });
  }

  function muatPeringkat(paksa) {
    if (!R.viewOpen) return;
    if (!paksa && R.rankDocs && Date.now() - R.rankAt < PENYEGAR_PERINGKAT) {
      renderRank();
      return;
    }
    R.rankLoading = true;
    R.rankErr = "";
    renderRank();
    const fs = firestore();
    if (!fs) {
      R.rankLoading = false;
      R.rankErr = "Peringkat butuh koneksi internet.";
      renderRank();
      return;
    }
    fs.collection("hanoi").limit(100).get()
      .then((snap) => {
        const docs = {};
        snap.forEach((doc) => {
          const d = doc.data() || {};
          if (d.absen) docs[String(d.absen)] = d;
        });
        R.rankDocs = docs;
        R.rankAt = Date.now();
        R.rankLoading = false;
        renderRank();
      })
      .catch(() => {
        R.rankLoading = false;
        R.rankErr = "Peringkat belum bisa dimuat.";
        renderRank();
      });
  }

  function hitungPeringkat(ring) {
    if (!R.rankDocs) return [];
    const key = String(ring);
    const rows = [];
    Object.keys(R.rankDocs).forEach((absen) => {
      const d = R.rankDocs[absen] || {};
      const lv = d.levels && d.levels[key];
      if (!lv) return;
      const l = normalLevel(lv);
      if (l.wins <= 0 || !l.bestMoves) return;
      rows.push({
        absen,
        name: d.name || namaSiswa(absen, "Siswa " + absen),
        bestMoves: l.bestMoves,
        bestRecordMs: l.bestRecordMs,
        wins: l.wins,
      });
    });
    rows.sort((a, b) => a.bestMoves - b.bestMoves
      || a.bestRecordMs - b.bestRecordMs
      || b.wins - a.wins);
    return rows;
  }

  /* ================= RENDER UI ================= */

  function renderRingChips() {
    if (!elRings) return;
    let html = "";
    for (let n = MIN_RING; n <= MAX_RING; n++) {
      const aktif = n === R.ring;
      html += '<button type="button" class="hn-ring-chip' + (aktif ? " is-active" : "") +
        '" data-hn-ring="' + n + '" aria-pressed="' + (aktif ? "true" : "false") + '">' + n + "</button>";
    }
    elRings.innerHTML = html;
    if (elRingInfo) {
      elRingInfo.textContent = R.ring + " ring · minimal " + angka(langkahMinimal(R.ring)) + " langkah";
    }
  }

  function renderHud() {
    if (elMoves) elMoves.textContent = angka(R.state ? R.state.moves : 0);
    if (elTime) elTime.textContent = formatWaktu(waktuSekarang());
  }

  function setStatus(teks) {
    if (elStatus) elStatus.textContent = teks;
  }

  function aturStatus() {
    const s = R.state;
    if (!s) return;
    if (s.finished) { setStatus("Selesai!"); return; }
    if (R.selected >= 0) { setStatus("Ring terangkat · pilih tiang tujuan"); return; }
    if (s.moves === 0) { setStatus("Siap · ketuk tiang kiri"); return; }
    setStatus("Lanjutkan");
  }
  function renderStatistik() {
    if (!elStats) return;
    const levels = normalLevels(R.stats.levels);
    const total = totalStatistik(levels);
    if (elStatsBadge) {
      elStatsBadge.textContent = total.wins > 0 ? angka(total.wins) + " menang" : "Belum main";
    }

    if (total.wins <= 0) {
      elStats.innerHTML =
        '<div class="hn-empty">Belum ada statistik. Selesaikan satu menara dulu, mulai dari 3 ring!</div>';
      return;
    }

    let html = '<div class="hn-nums">' +
      '<div><span>Menang</span><strong>' + angka(total.wins) + "</strong></div>" +
      '<div><span>Ring tertinggi</span><strong>' + angka(total.bestRing) + "</strong></div>" +
      '<div><span>Total langkah</span><strong>' + angka(total.totalMoves) + "</strong></div>" +
      '<div><span>Total waktu</span><strong>' + formatWaktu(total.totalMs) + "</strong></div>" +
      "</div>";

    html += '<div class="hn-table-wrap"><table class="hn-table">' +
      "<thead><tr><th>Ring</th><th>Menang</th><th>Rekor</th><th>Waktu</th><th>Minimal</th></tr></thead><tbody>";
    for (let n = MIN_RING; n <= MAX_RING; n++) {
      const lv = levels[String(n)];
      if (!lv || lv.wins <= 0) continue;
      html += '<tr class="' + (n === R.ring ? "is-current" : "") + '">' +
        "<td><strong>" + n + "</strong></td>" +
        "<td>" + angka(lv.wins) + "</td>" +
        "<td>" + angka(lv.bestMoves) + " l</td>" +
        "<td>" + formatWaktu(lv.bestTimeMs) + "</td>" +
        "<td>" + angka(langkahMinimal(n)) + "</td>" +
        "</tr>";
    }
    html += "</tbody></table></div>";
    elStats.innerHTML = html;
  }

  function renderRank() {
    if (!elRank) return;
    if (elRankRing) elRankRing.textContent = R.ring + " ring";

    if (R.rankErr) {
      elRank.innerHTML = '<p class="hn-rank-hint">' + esc(R.rankErr) + "</p>";
      renderRankFooter();
      return;
    }
    if (R.rankLoading && !R.rankDocs) {
      elRank.innerHTML = '<p class="hn-rank-hint">Memuat peringkat...</p>';
      return;
    }

    const rows = hitungPeringkat(R.ring);
    if (!rows.length) {
      elRank.innerHTML = '<p class="hn-rank-hint">Belum ada yang menyelesaikan ' + R.ring +
        " ring. Jadi yang pertama!</p>";
      renderRankFooter();
      return;
    }

    const medali = ["🥇", "🥈", "🥉"];
    const top = rows.slice(0, 10);
    let html = '<ol class="hn-rank-list">' + top.map((row, i) => {
      const aku = R.user && String(R.user.absen) === String(row.absen);
      return '<li class="hn-rank-row' + (aku ? " is-me" : "") + '">' +
        '<span class="hn-rank-no">' + (medali[i] || i + 1) + "</span>" +
        '<span class="hn-rank-name">' + esc(row.name) + "</span>" +
        '<span class="hn-rank-time"><strong>' + angka(row.bestMoves) + " l</strong><small>" +
        formatWaktu(row.bestRecordMs) + "</small></span>" +
        "</li>";
    }).join("") + "</ol>";

    const punyaku = R.user ? rows.findIndex((r) => String(r.absen) === String(R.user.absen)) : -1;
    if (punyaku >= 10) {
      const row = rows[punyaku];
      html += '<p class="hn-rank-me">Posisi kamu: <strong>#' + (punyaku + 1) + "</strong> · " +
        angka(row.bestMoves) + " langkah · " + formatWaktu(row.bestRecordMs) + "</p>";
    }
    elRank.innerHTML = html;
    renderRankFooter();
  }

  function renderRankFooter() {
    if (!elRank) return;
    const lv = levelSekarang();
    let teks;
    if (R.user && lv.bestMoves) {
      teks = "Rekor kamu: <strong>" + angka(lv.bestMoves) + " langkah</strong> · " +
        formatWaktu(lv.bestRecordMs);
    } else if (R.user) {
      teks = "Belum ada rekor di " + R.ring + " ring. Selesaikan dulu!";
    } else {
      teks = "Login biar namamu masuk peringkat.";
    }
    elRank.insertAdjacentHTML("beforeend", '<p class="hn-rank-me">' + teks + "</p>");
  }

  function renderSemua() {
    renderRingChips();
    renderHud();
    aturStatus();
    renderStatistik();
    renderRank();
  }

  /* ================= WAKTU ================= */

  function waktuSekarang() {
    const s = R.state;
    if (!s || !s.startedAt) return 0;
    if (s.finished) return R.elapsedMs;
    return Date.now() - s.startedAt;
  }

  /* ================= GAMBAR ================= */

  function bacaPalet() {
    let cs;
    try { cs = getComputedStyle(document.documentElement); } catch (err) { cs = null; }
    const ambil = (nama, cadangan) => {
      if (!cs) return cadangan;
      const v = cs.getPropertyValue(nama).trim();
      return v || cadangan;
    };
    return {
      boardTop: ambil("--t-soft-a", "#F2FBF6"),
      boardFront: ambil("--t-soft-b", "#D9F0E1"),
      boardSide: ambil("--t-soft-line", "#C8E5D3"),
      boardLine: ambil("--t-soft-line", "#C8E5D3"),
      hint: ambil("--emerald", "#2F8F5B"),
      ink: ambil("--forest", "#17392A"),
      glow: ambil("--t-hero-c", "#2F8F5B"),
    };
  }

  const KAYU = {
    front: "#C79E67",
    top: "#E9CA9C",
    side: "#A87C46",
    line: "rgba(61, 40, 18, 0.35)",
  };

  function warnaRing(size, n) {
    const rasio = n > 1 ? (size - 1) / (n - 1) : 0;
    const hue = 8 + rasio * 336;
    return {
      front: "hsl(" + hue + ", 62%, 55%)",
      top: "hsl(" + hue + ", 68%, 66%)",
      side: "hsl(" + hue + ", 56%, 43%)",
      line: "rgba(18, 36, 26, 0.5)",
    };
  }

  function hitungLayout(w, h, n) {
    const lebar = Math.max(220, w);
    const tinggi = Math.max(180, h);
    const baseY = tinggi * 0.84;
    const topY = tinggi * 0.13;
    const pegX = [lebar * 0.22, lebar * 0.5, lebar * 0.78];
    const maxW = Math.min(lebar * 0.25, 300);
    const minW = Math.max(16, maxW * 0.28);
    const th = Math.max(5, Math.min(22, (baseY - topY - 26) / (n + 1)));
    return {
      w: lebar,
      h: tinggi,
      baseY,
      topY,
      pegX,
      maxW,
      minW,
      th,
      discH: th * 0.92,
      depth: Math.max(5, th * 0.85),
      postW: Math.max(5, th * 0.52),
      postH: th * 0.62,
    };
  }

  function lebarRing(size, n, L) {
    const rasio = n > 1 ? (size - 1) / (n - 1) : 1;
    return L.minW + rasio * (L.maxW - L.minW);
  }

  function bulatPath(c, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, h / 2, w / 2));
    c.beginPath();
    c.moveTo(x + radius, y);
    c.lineTo(x + w - radius, y);
    c.quadraticCurveTo(x + w, y, x + w, y + radius);
    c.lineTo(x + w, y + h - radius);
    c.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    c.lineTo(x + radius, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - radius);
    c.lineTo(x, y + radius);
    c.quadraticCurveTo(x, y, x + radius, y);
    c.closePath();
  }

  // Kotak voxel 2.5D: sisi depan membulat, atap miring, sisi kanan gelap.
  function gambarKotak(c, cx, bawah, lebar, tinggi, kedalaman, warna, radius) {
    const o = kedalaman * 0.62;
    const kiri = cx - lebar / 2;
    const kanan = cx + lebar / 2;
    const atas = bawah - tinggi;

    c.beginPath();
    c.moveTo(kanan, atas);
    c.lineTo(kanan + o, atas - o);
    c.lineTo(kanan + o, bawah - o);
    c.lineTo(kanan, bawah);
    c.closePath();
    c.fillStyle = warna.side;
    c.fill();
    c.strokeStyle = warna.line;
    c.lineWidth = 1;
    c.stroke();

    c.beginPath();
    c.moveTo(kiri, atas);
    c.lineTo(kiri + o, atas - o);
    c.lineTo(kanan + o, atas - o);
    c.lineTo(kanan, atas);
    c.closePath();
    c.fillStyle = warna.top;
    c.fill();
    c.stroke();

    bulatPath(c, kiri, atas, lebar, tinggi, radius);
    const g = c.createLinearGradient(0, atas, 0, bawah);
    g.addColorStop(0, warna.top);
    g.addColorStop(0.35, warna.front);
    g.addColorStop(1, warna.side);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = warna.line;
    c.stroke();
  }

  function gambarPanggung(c, L, palet, now) {
    // cahaya lantai
    c.save();
    const glow = c.createRadialGradient(L.w / 2, L.baseY + L.th * 2, 10, L.w / 2, L.baseY + L.th * 2, L.w * 0.6);
    glow.addColorStop(0, "rgba(47, 143, 91, 0.16)");
    glow.addColorStop(1, "rgba(47, 143, 91, 0)");
    c.fillStyle = glow;
    c.fillRect(0, L.baseY - L.th * 3, L.w, L.h - L.baseY + L.th * 4);
    c.restore();

    // bayangan panggung
    c.save();
    c.beginPath();
    c.ellipse(L.w / 2, L.baseY + L.th * 1.15, L.w * 0.44, L.th * 1.5, 0, 0, Math.PI * 2);
    c.fillStyle = "rgba(23, 57, 42, 0.12)";
    c.fill();
    c.restore();

    gambarKotak(c, L.w / 2, L.baseY + L.th * 0.5, L.w * 0.9, L.th * 1.1, L.th * 1.15, {
      front: palet.boardFront,
      top: palet.boardTop,
      side: palet.boardSide,
      line: palet.boardLine,
    }, 14);

    // tiga alas tiang
    for (let p = 0; p < 3; p++) {
      c.save();
      c.beginPath();
      c.ellipse(L.pegX[p], L.baseY - L.th * 0.32, L.postW * 1.35, L.postW * 0.5, 0, 0, Math.PI * 2);
      c.fillStyle = "rgba(23, 57, 42, 0.16)";
      c.fill();
      c.restore();
    }

    // sorot petunjuk
    if (R.hint && R.hint.from !== R.hint.to) {
      const pulsa = 0.45 + 0.35 * Math.sin(now / 260);
      c.save();
      c.strokeStyle = palet.hint;
      c.globalAlpha = Math.max(0.18, pulsa);
      c.lineWidth = 3;
      [R.hint.from, R.hint.to].forEach((p) => {
        bulatPath(c, L.pegX[p] - L.maxW * 0.52, L.topY - L.th * 1.4,
          L.maxW * 1.04, L.baseY - L.topY + L.th * 1.6, 16);
        c.stroke();
      });
      c.globalAlpha = 1;
      c.fillStyle = palet.hint;
      const mx = (L.pegX[R.hint.from] + L.pegX[R.hint.to]) / 2;
      const arah = R.hint.to > R.hint.from ? 1 : -1;
      c.beginPath();
      c.moveTo(mx + arah * 8, L.topY - L.th * 2.6);
      c.lineTo(mx - arah * 8, L.topY - L.th * 1.7);
      c.lineTo(mx - arah * 8, L.topY - L.th * 3.5);
      c.closePath();
      c.fill();
      c.restore();
    }
  }

  function gambarTiang(c, L, p) {
    const bawah = L.baseY - L.th * 0.25;
    const atas = L.topY;
    gambarKotak(c, L.pegX[p], bawah, L.postW, bawah - atas, L.th * 0.55, KAYU, 2);
    gambarKotak(c, L.pegX[p], atas + L.th * 0.05, L.postW * 1.5, L.th * 0.42, L.th * 0.5, KAYU, 2);
  }

  function gambarRing(c, L, size, x, bawah) {
    const lebar = lebarRing(size, R.state.n, L);
    gambarKotak(c, x, bawah, lebar, L.discH, L.depth, warnaRing(size, R.state.n), L.discH * 0.42);
  }

  function gambar(c, now) {
    if (!R.board || !R.state) return;
    const L = hitungLayout(R.board.w, R.board.h, R.state.n);
    R.layout = L;
    const palet = R.palet || bacaPalet();

    c.clearRect(0, 0, L.w, L.h);
    gambarPanggung(c, L, palet, now);

    const s = R.state;
    for (let p = 0; p < 3; p++) {
      gambarTiang(c, L, p);
      const peg = s.pegs[p];
      const lewati = R.anim ? 0 : (R.selected === p ? 1 : 0);
      for (let j = 0; j < peg.length - lewati; j++) {
        const bawah = L.baseY - j * L.th;
        const sedangTerbang = R.anim && R.anim.to === p && j === peg.length - 1;
        if (sedangTerbang) continue;
        gambarRing(c, L, peg[j], L.pegX[p], bawah);
      }
    }

    // ring terangkat
    if (R.selected >= 0) {
      const peg = s.pegs[R.selected];
      if (peg.length) {
        const size = peg[peg.length - 1];
        const dasarStack = L.baseY - (peg.length - 1) * L.th;
        const naik = dasarStack - L.th * 2.1 - Math.sin(now / 240) * 2.2;
        c.save();
        c.beginPath();
        c.ellipse(L.pegX[R.selected], naik + 4, lebarRing(size, s.n, L) * 0.5, L.th * 0.32, 0, 0, Math.PI * 2);
        c.fillStyle = "rgba(23, 57, 42, 0.18)";
        c.fill();
        c.restore();
        gambarRing(c, L, size, L.pegX[R.selected], naik);
      }
    }

    // ring yang sedang pindah
    if (R.anim) {
      const a = R.anim;
      const t = Math.max(0, Math.min(1, (now - a.start) / a.dur));
      let x = a.x0;
      let bawah = a.y0;
      const titikNaik = Math.min(a.y0, a.y1) - L.th * 2.6;
      if (t < 0.28) {
        const k = t / 0.28;
        const e = k * k;
        bawah = a.y0 + (titikNaik - a.y0) * e;
      } else if (t < 0.72) {
        const k = (t - 0.28) / 0.44;
        x = a.x0 + (a.x1 - a.x0) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
        bawah = titikNaik;
      } else {
        const k = (t - 0.72) / 0.28;
        const e = 1 - (1 - k) * (1 - k);
        x = a.x1;
        bawah = titikNaik + (a.y1 - titikNaik) * e;
      }
      c.save();
      c.beginPath();
      c.ellipse(x, bawah + 4, lebarRing(a.size, s.n, L) * 0.5, L.th * 0.28, 0, 0, Math.PI * 2);
      c.fillStyle = "rgba(23, 57, 42, 0.16)";
      c.fill();
      c.restore();
      gambarRing(c, L, a.size, x, bawah);
    }

    // konfeti kemenangan
    R.confetti.forEach((p) => {
      if (p.hidup <= 0) return;
      c.save();
      c.globalAlpha = Math.min(1, p.hidup);
      c.fillStyle = p.warna;
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    });
  }

  /* ================= LOOP ================= */

  function buatKonfeti(L) {
    const out = [];
    for (let i = 0; i < 54; i++) {
      out.push({
        x: L.w / 2 + (Math.random() - 0.5) * L.w * 0.35,
        y: L.h * 0.24 + Math.random() * L.h * 0.1,
        vx: (Math.random() - 0.5) * 2.8,
        vy: -1.2 - Math.random() * 3.4,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.34,
        w: 3 + Math.random() * 5,
        h: 3 + Math.random() * 5,
        warna: "hsl(" + Math.random() * 360 + ", 72%, 58%)",
        hidup: 1.4,
      });
    }
    return out;
  }

  function updateKonfeti(dt) {
    if (!R.confetti.length) return;
    R.confetti.forEach((p) => {
      p.vy += 0.11 * (dt / 16.7);
      p.x += p.vx * (dt / 16.7);
      p.y += p.vy * (dt / 16.7);
      p.rot += p.vr;
      p.hidup -= dt / 2200;
    });
    R.confetti = R.confetti.filter((p) => p.hidup > 0 && p.y < R.board.h + 20);
  }

  function loop(ts) {
    if (!R.viewOpen) return;
    const now = performance.now();
    const dt = Math.min(60, now - (R.lastTs || now));
    R.lastTs = now;

    if (canvas && ctx) {
      R.frame += 1;
      if (R.frame % 30 === 0) R.palet = bacaPalet();
      gambar(ctx, now);
    }

    if (R.anim && now - R.anim.start >= R.anim.dur) {
      R.anim = null;
      if (R.state.finished && !R.winShown) tampilMenang();
    }
    updateKonfeti(dt);
    renderHud();

    R.rafId = requestAnimationFrame(loop);
  }

  function mulaiLoop() {
    if (R.rafId) return;
    R.lastTs = 0;
    R.rafId = requestAnimationFrame(loop);
  }

  function hentikanLoop() {
    if (R.rafId) cancelAnimationFrame(R.rafId);
    R.rafId = 0;
  }

  /* ================= AKSI ================= */

  function ukurKanvas() {
    if (!canvas || !elStage) return;
    const rect = elStage.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    R.board = { w, h };
    R.layout = hitungLayout(w, h, R.state ? R.state.n : R.ring);
  }

  function resetState(n) {
    R.state = stateBaru(n || R.ring);
    R.selected = -1;
    R.anim = null;
    R.winShown = false;
    R.elapsedMs = 0;
    R.confetti = [];
    R.hint = null;
    R.ditutupPada = 0;
    clearTimeout(R.hintTimer);
    if (elOver) elOver.hidden = true;
    if (R.board) R.layout = hitungLayout(R.board.w, R.board.h, R.state.n);
    renderHud();
    aturStatus();
  }

  function pilihRing(n) {
    const baru = Math.min(MAX_RING, Math.max(MIN_RING, Math.round(Number(n) || R.ring)));
    if (baru === R.ring) return;
    const s = R.state;
    if (s && s.moves > 0 && !s.finished &&
        !window.confirm("Ganti ke " + baru + " ring? Progres saat ini bakal diulang dari awal.")) {
      renderRingChips();
      return;
    }
    R.ring = baru;
    resetState(baru);
    renderRingChips();
    renderStatistik();
    renderRank();
    sfx("buttonClick");
  }

  function tanganiPeg(p) {
    const s = R.state;
    if (!s || R.anim || s.finished) return;
    if (p < 0 || p > 2) return;
    R.hint = null;
    clearTimeout(R.hintTimer);

    if (R.selected < 0) {
      if (!s.pegs[p].length) {
        sfx("lockedPick");
        tampilNotice("Tiang " + (p + 1) + " kosong. Pilih tiang yang ada ring-nya.");
        return;
      }
      R.selected = p;
      sfx("buttonClick");
      aturStatus();
      return;
    }

    if (R.selected === p) {
      R.selected = -1;
      sfx("buttonClick");
      aturStatus();
      return;
    }

    const dari = R.selected;
    if (!langkahSah(s, dari, p)) {
      sfx("errorSound");
      getarPanggung();
      setStatus("Ring besar tidak boleh di atas ring kecil");
      tampilNotice("Langkah itu tidak sah: ring besar tidak bisa menimpa ring kecil.");
      return;
    }

    const L = R.layout || hitungLayout(R.board ? R.board.w : 360, R.board ? R.board.h : 260, s.n);
    const size = s.pegs[dari][s.pegs[dari].length - 1];
    const y0 = L.baseY - (s.pegs[dari].length - 1) * L.th;
    s.pegs[dari].pop();
    s.pegs[p].push(size);
    s.moves += 1;
    s.undo.push({ from: dari, to: p, size });
    const y1 = L.baseY - (s.pegs[p].length - 1) * L.th;

    if (!s.startedAt) {
      s.startedAt = Date.now();
      sfx("timerStart");
    } else {
      sfx("buttonClick");
    }

    R.selected = -1;
    R.anim = {
      size,
      from: dari,
      to: p,
      x0: L.pegX[dari],
      y0,
      x1: L.pegX[p],
      y1,
      start: performance.now(),
      dur: 240,
    };

    if (selesai(s)) {
      s.finished = true;
      R.elapsedMs = Date.now() - s.startedAt;
    }
    renderHud();
    aturStatus();
  }

  function getarPanggung() {
    if (!elStage) return;
    elStage.classList.remove("is-shake");
    void elStage.offsetWidth;
    elStage.classList.add("is-shake");
    clearTimeout(R.shakeTimer);
    R.shakeTimer = setTimeout(() => elStage.classList.remove("is-shake"), 380);
  }

  function ulangi() {
    if (R.anim) return;
    const s = R.state;
    if (s && s.moves > 0 && !s.finished &&
        !window.confirm("Ulangi menara ini dari awal?")) return;
    resetState(R.ring);
    sfx("resetSound");
  }

  function undo() {
    const s = R.state;
    if (!s || R.anim) return;
    if (s.finished) {
      tampilNotice("Menara sudah selesai. Tekan Ulangi buat main lagi.");
      sfx("lockedPick");
      return;
    }
    if (!s.undo.length) {
      tampilNotice("Belum ada langkah yang bisa dibatalkan.");
      sfx("lockedPick");
      return;
    }
    const m = s.undo.pop();
    const size = s.pegs[m.to][s.pegs[m.to].length - 1];
    if (size !== m.size) return;
    s.pegs[m.to].pop();
    s.pegs[m.from].push(size);
    s.moves = Math.max(0, s.moves - 1);
    if (s.moves === 0) s.startedAt = 0;
    R.selected = -1;
    R.hint = null;
    renderHud();
    aturStatus();
    sfx("resetSound");
  }

  function mintaPetunjuk() {
    const s = R.state;
    if (!s || s.finished || R.anim) return;
    const langkah = petunjuk(s);
    if (!langkah) {
      tampilNotice("Menara sudah tersusun rapi.");
      return;
    }
    R.selected = -1;
    R.hint = { from: langkah.from, to: langkah.to };
    clearTimeout(R.hintTimer);
    R.hintTimer = setTimeout(() => {
      R.hint = null;
      aturStatus();
    }, 3600);
    setStatus("Petunjuk: tiang " + (langkah.from + 1) + " ke tiang " + (langkah.to + 1));
    tampilNotice("Pindahkan ring dari tiang " + (langkah.from + 1) + " ke tiang " + (langkah.to + 1) + ".");
    sfx("buttonClick");
  }

  function tampilMenang() {
    const s = R.state;
    if (!s) return;
    const n = s.n;
    const moves = s.moves;
    const ms = R.elapsedMs;
    const key = String(n);
    const lama = normalLevel(R.stats.levels[key]);
    const rekorBaru = !lama.bestMoves || moves < lama.bestMoves ||
      (moves === lama.bestMoves && (!lama.bestRecordMs || ms < lama.bestRecordMs));
    const sempurna = moves === langkahMinimal(n);

    R.stats.levels[key] = catatMenang(lama, moves, ms);
    simpanLokal();
    renderStatistik();
    setStatus("Selesai!");
    sfx("resultReveal");

    if (R.board) R.confetti = buatKonfeti(hitungLayout(R.board.w, R.board.h, n));

    if (elOverIcon) elOverIcon.textContent = rekorBaru ? "🏆" : "🎉";
    if (elOverTitle) elOverTitle.textContent = sempurna ? "Sempurna!" : "Selesai!";
    if (elOverSummary) elOverSummary.textContent = angka(moves) + " langkah · " + formatWaktu(ms);
    if (elOverNote) {
      let catatan = "Minimal " + angka(langkahMinimal(n)) + " langkah untuk " + n + " ring. ";
      if (rekorBaru) catatan += "Rekor pribadi baru!";
      else catatan += "Rekor kamu " + angka(lama.bestMoves) + " langkah.";
      catatan += R.user ? " Peringkat akun ikut diperbarui." : " Login biar masuk peringkat.";
      elOverNote.textContent = catatan;
    }
    if (elOver) elOver.hidden = false;

    simpanMenangFS(moves, ms);
  }

  /* ================= LIFECYCLE ================= */

  function buka() {
    R.viewOpen = true;
    const view = document.getElementById("game-hanoi-view");
    if (view) view.hidden = false;

    const user = getCurrentUser();
    const baru = user ? String(user.absen) : "";
    const lama = R.user ? String(R.user.absen) : "";
    if (lama !== baru) {
      R.user = user || null;
      muatLokal();
      resetState(R.ring);
    } else if (!R.state) {
      R.user = user || null;
      muatLokal();
      resetState(R.ring);
    }

    // Timer berhenti selama game ditutup, lanjut lagi saat dibuka.
    if (R.ditutupPada && R.state && R.state.startedAt && !R.state.finished) {
      R.state.startedAt += Date.now() - R.ditutupPada;
    }
    R.ditutupPada = 0;

    renderSemua();
    R.palet = bacaPalet();
    requestAnimationFrame(() => {
      ukurKanvas();
      renderHud();
    });
    mulaiLoop();
    muatDariAkun();
    muatPeringkat();
  }

  function tutup() {
    R.viewOpen = false;
    if (R.state && R.state.startedAt && !R.state.finished) R.ditutupPada = Date.now();
    R.selected = -1;
    R.anim = null;
    R.confetti = [];
    R.hint = null;
    clearTimeout(R.hintTimer);
    clearTimeout(R.noticeTimer);
    if (elNotice) elNotice.classList.remove("is-on");
    hentikanLoop();
    return true;
  }

  function akunBerubah(user) {
    R.user = user || null;
    muatLokal();
    resetState(R.ring);
    renderSemua();
    if (R.viewOpen) {
      muatDariAkun();
      muatPeringkat(true);
    } else {
      R.rankDocs = null;
      R.rankAt = 0;
    }
  }

  function ringkas(login) {
    try {
      const user = getCurrentUser();
      const key = KUNCI_LOKAL + (user ? String(user.absen) : "guest");
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      const levels = raw && raw.levels ? normalLevels(raw.levels) : {};
      const total = totalStatistik(levels);
      if (total.wins > 0) {
        let rekor = 0;
        Object.keys(levels).forEach((k) => {
          const lv = levels[k];
          if (lv.bestMoves && (!rekor || lv.bestMoves < rekor)) rekor = lv.bestMoves;
        });
        return "🗼 " + angka(total.wins) + " menang · rekor " + angka(rekor) + " langkah";
      }
      return login ? "3–20 ring · pilih levelmu" : "Tanpa login · 3–20 ring";
    } catch (err) {
      return "3–20 ring · 3D voxel";
    }
  }

  /* ================= INIT ================= */

  function init() {
    const app = document.getElementById("hn-app");
    if (!app) return;

    canvas = document.getElementById("hn-canvas");
    elStage = document.getElementById("hn-stage");
    elTime = document.getElementById("hn-time");
    elMoves = document.getElementById("hn-moves");
    elStatus = document.getElementById("hn-status");
    elRingInfo = document.getElementById("hn-ring-info");
    elRings = document.getElementById("hn-rings");
    elOver = document.getElementById("hn-over");
    elOverIcon = document.getElementById("hn-over-icon");
    elOverTitle = document.getElementById("hn-over-title");
    elOverSummary = document.getElementById("hn-over-summary");
    elOverNote = document.getElementById("hn-over-note");
    elStats = document.getElementById("hn-stats");
    elStatsBadge = document.getElementById("hn-stats-badge");
    elRank = document.getElementById("hn-rank");
    elRankRing = document.getElementById("hn-rank-ring");
    elNotice = document.getElementById("hn-notice");

    if (canvas) {
      ctx = canvas.getContext("2d");
      canvas.addEventListener("pointerdown", (e) => {
        if (!R.viewOpen || !R.layout) return;
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const L = R.layout;
        const batas1 = (L.pegX[0] + L.pegX[1]) / 2;
        const batas2 = (L.pegX[1] + L.pegX[2]) / 2;
        tanganiPeg(x < batas1 ? 0 : (x < batas2 ? 1 : 2));
      });
    }

    app.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-hn-ring]");
      if (chip) {
        pilihRing(Number(chip.dataset.hnRing));
        return;
      }
      const aksi = e.target.closest("[data-hn-action]");
      if (!aksi) return;
      switch (aksi.dataset.hnAction) {
        case "undo": undo(); break;
        case "ulang": ulangi(); break;
        case "petunjuk": mintaPetunjuk(); break;
        case "tutup-over": if (elOver) elOver.hidden = true; sfx("modalClose"); break;
        default: break;
      }
    });

    document.addEventListener("keydown", (e) => {
      if (!R.viewOpen) return;
      const view = document.getElementById("game-hanoi-view");
      if (!view || view.hidden) return;
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;
      if (e.key === "1" || e.key === "2" || e.key === "3") {
        e.preventDefault();
        tanganiPeg(Number(e.key) - 1);
      } else if (e.key === "u" || e.key === "U") {
        e.preventDefault();
        undo();
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        ulangi();
      }
    });

    if (window.ResizeObserver && elStage) {
      const ro = new ResizeObserver(() => {
        if (R.viewOpen) ukurKanvas();
      });
      ro.observe(elStage);
    } else {
      window.addEventListener("resize", () => { if (R.viewOpen) ukurKanvas(); });
    }

    R.user = getCurrentUser();
    muatLokal();
    resetState(R.ring);
    renderSemua();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  window.HanoiEngine = {
    MIN_RING,
    MAX_RING,
    stateBaru,
    langkahSah,
    selesai,
    langkahMinimal,
    petunjuk,
    normalLevel,
    normalLevels,
    catatMenang,
    gabungLevel,
    gabungLevels,
    totalStatistik,
    formatWaktu,
    lebarRing,
    hitungLayout,
  };
  window.hanoiBuka = buka;
  window.hanoiTutup = tutup;
  window.hanoiAkunBerubah = akunBerubah;
  window.hanoiRingkas = ringkas;
})();
