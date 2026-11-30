/* chat.js — chat privat 1-on-1 gaya WA (Firestore tanpa server) */
(function () {
  "use strict";

  const CHAT_PESAN_MAKS = 500;
  const CHAT_RIWAYAT_MAKS = 200;
  const CHAT_THREAD_MAKS = 120;

  const AI_RIWAYAT_STORE = "kelas73-chat-ai-riwayat";
  const AI_RIWAYAT_MAKS = 40;

  // Data kelas untuk AI Chat 7.3. Ubah di sini kalau nanti naik ke kelas 8.
  const AI_DATA_KELAS = {
    nama: "Little Rondentia 7.3",
    sekolah: "SMP Smart Cibinong",
    tahunAjaran: "2026 - 2027",
    jumlahSiswa: 32,
    waliKelas: "Pak Andrian",
    dibuatOleh: "Putu Yoga Pradhana Amarta",
    linkOwner: "https://yogacihuy.github.io/YogaWeb/",
  };

  let chatUser = null;
  let chatThreads = [];
  let chatAktif = null;
  let chatAiAktif = false;
  let chatAiSibuk = false;
  let chatAiMemuat = false;
  let chatAiError = "";
  let chatAiPesan = [];
  let chatUnsubThreads = null;
  let chatUnsubPesan = null;
  let chatTerpasang = false;
  let chatNoticeTimer = null;
  let chatTahu = new Map();
  let chatTahuSiap = false;
  let chatToastTimer = null;
  let hadiahUnsub = null;
  let hadiahAbsen = null;

  function el(id) {
    return document.getElementById(id);
  }

  function dbChat() {
    try {
      return typeof db !== "undefined" && db ? db : null;
    } catch (err) {
      return null;
    }
  }

  function esc(teks) {
    return String(teks == null ? "" : teks)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function bunyi(nama) {
    try {
      if (typeof SoundFX !== "undefined" && typeof SoundFX[nama] === "function") SoundFX[nama]();
    } catch (err) {}
  }

  function namaSiswa(absen) {
    const n = Number(absen);
    try {
      if (typeof window.gameProfilNama === "function") {
        const kustom = window.gameProfilNama(n);
        if (kustom) return kustom;
      }
    } catch (err) {}
    try {
      if (typeof getMergedAccount === "function") {
        const akun = getMergedAccount(n);
        if (akun) return akun.namaPanggilan || akun.namaLengkap || `Absen ${n}`;
      }
    } catch (err) {}
    return `Absen ${n}`;
  }

  function inisial(nama) {
    const bagian = String(nama || "?").trim().split(/\s+/).filter(Boolean);
    const hasil = bagian.slice(0, 2).map((b) => b.charAt(0)).join("");
    return (hasil || "?").toUpperCase();
  }

  function hue(absen) {
    return (Number(absen) * 47) % 360;
  }

  function avatarInner(absen, nama) {
    let emoji = "";
    let foto = "";
    try {
      foto = typeof window.gameProfilFoto === "function" ? window.gameProfilFoto(Number(absen)) : "";
      emoji = typeof window.gameProfilAvatar === "function" ? window.gameProfilAvatar(Number(absen)) : "";
    } catch (err) {
      foto = "";
      emoji = "";
    }
    if (foto) return `<img class="chat-avatar-foto" src="${esc(foto)}" alt="">`;
    return emoji ? esc(emoji) : esc(inisial(nama));
  }

  function avatarHtml(absen, nama, kelas) {
    return `<span class="chat-avatar ${kelas || ""}" style="--chat-hue:${hue(absen)}" aria-hidden="true">${avatarInner(absen, nama)}</span>`;
  }

  function idThread(a, b) {
    const min = Math.min(Number(a), Number(b));
    const max = Math.max(Number(a), Number(b));
    return `p${min}-${max}`;
  }

  function lawanDari(t) {
    const aku = chatUser ? Number(chatUser.absen) : 0;
    const peserta = Array.isArray(t && t.peserta) ? t.peserta.map(Number) : [];
    return peserta.find((x) => x !== aku) || 0;
  }

  function unreadDari(t) {
    if (!t || !t.unread || !chatUser) return 0;
    const n = Number(t.unread[String(chatUser.absen)]);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function jamTeks(at) {
    const d = new Date(Number(at));
    if (!Number.isFinite(d.getTime())) return "";
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }

  function waktuTeks(at) {
    const d = new Date(Number(at));
    if (!Number.isFinite(d.getTime())) return "";
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return jamTeks(at);
    const kemarin = new Date(now);
    kemarin.setDate(now.getDate() - 1);
    if (d.toDateString() === kemarin.toDateString()) return `Kemarin ${jamTeks(at)}`;
    return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
  }

  function hariTeks(at) {
    const d = new Date(Number(at));
    if (!Number.isFinite(d.getTime())) return "";
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return "Hari ini";
    const kemarin = new Date(now);
    kemarin.setDate(now.getDate() - 1);
    if (d.toDateString() === kemarin.toDateString()) return "Kemarin";
    return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
  }

  function tampilNotice(pesan, galat) {
    const n = el("chat-notice");
    if (!n) return;
    n.textContent = pesan;
    n.classList.toggle("is-error", !!galat);
    n.hidden = false;
    clearTimeout(chatNoticeTimer);
    chatNoticeTimer = setTimeout(() => {
      n.hidden = true;
    }, 5000);
  }

  function sembunyikanNotice() {
    const n = el("chat-notice");
    if (n) n.hidden = true;
  }

  function halamanChatTerbuka() {
    const panel = document.querySelector('[data-page-panel="chat"]');
    return !!panel && !panel.hidden;
  }

  function sedangLihatThread(lawan) {
    if (document.visibilityState !== "visible") return false;
    if (!chatAktif || Number(chatAktif.absen) !== Number(lawan)) return false;
    return halamanChatTerbuka();
  }

  function notifBrowserAda() {
    return typeof Notification !== "undefined" && typeof Notification.requestPermission === "function";
  }

  function perbaruiBarisNotif() {
    const baris = el("chat-notif-row");
    if (!baris) return;
    const cap = window.Capacitor;
    const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
    if (!chatUser || native || !notifBrowserAda()) {
      baris.hidden = true;
      return;
    }
    baris.hidden = Notification.permission === "granted";
  }

  function mintaIzinNotifChat() {
    if (!notifBrowserAda() || Notification.permission !== "default") return;
    try {
      Notification.requestPermission()
        .then(() => perbaruiBarisNotif())
        .catch(() => {});
    } catch (err) {}
  }

  function sembunyikanToastChat() {
    const root = el("chat-toast-root");
    if (root) root.innerHTML = "";
    clearTimeout(chatToastTimer);
  }

  function bukaChatDariNotif(lawan) {
    const tab = document.querySelector('[data-page-tab="chat"]');
    if (tab) tab.click();
    setTimeout(() => {
      if (!chatUser || !lawan) return;
      chatBuka();
      bukaRuang(lawan);
      try {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {}
    }, 60);
  }

  function tampilToastChat(lawan, teks) {
    const root = el("chat-toast-root");
    if (!root) return;
    const nama = namaSiswa(lawan);
    const tombol = document.createElement("button");
    tombol.type = "button";
    tombol.className = "chat-toast";
    tombol.innerHTML = `
      ${avatarHtml(lawan, nama, "chat-avatar-sm")}
      <span class="chat-toast-isi">
        <strong>${esc(nama)}</strong>
        <small>${esc(String(teks || "Pesan baru").slice(0, 90))}</small>
      </span>`;
    tombol.addEventListener("click", () => {
      sembunyikanToastChat();
      bukaChatDariNotif(lawan);
    });
    root.innerHTML = "";
    root.appendChild(tombol);
    clearTimeout(chatToastTimer);
    chatToastTimer = setTimeout(sembunyikanToastChat, 6500);
  }

  function notifSistemChat(lawan, teks) {
    const nama = namaSiswa(lawan);
    const isi = String(teks || "Pesan baru").slice(0, 90);
    const cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
      const LN = cap.Plugins && cap.Plugins.LocalNotifications;
      if (LN) {
        try {
          LN.checkPermissions()
            .then((izin) => (izin.display === "granted" ? izin : LN.requestPermissions()))
            .then((izin) => {
              if (izin.display !== "granted") return;
              return LN.schedule({
                notifications: [
                  {
                    id: Math.floor(Date.now() % 2147483647),
                    title: `Chat dari ${nama}`,
                    body: isi,
                    schedule: { at: new Date(Date.now() + 600), allowWhileIdle: true },
                  },
                ],
              });
            })
            .catch(() => {});
        } catch (err) {}
        return;
      }
    }
    try {
      if (!notifBrowserAda() || Notification.permission !== "granted") return;
      const foto = typeof window.gameProfilFoto === "function" ? window.gameProfilFoto(Number(lawan)) : "";
      const notif = new Notification(`Chat dari ${nama}`, {
        body: isi,
        tag: `chat-${lawan}`,
        icon: foto || undefined,
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch (err) {}
        bukaChatDariNotif(lawan);
        notif.close();
      };
    } catch (err) {}
  }

  /* ---------------- Notifikasi hadiah masuk ---------------- */

  const HADIAH_STORE = "kelas73-hadiah-dilihat";

  function hadiahDilihatBaca(absen) {
    try {
      const raw = localStorage.getItem(`${HADIAH_STORE}-${absen}`);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
    } catch (err) {
      return [];
    }
  }

  function hadiahDilihatSimpan(absen, daftar) {
    try {
      localStorage.setItem(`${HADIAH_STORE}-${absen}`, JSON.stringify(daftar.slice(-60)));
    } catch (err) {}
  }

  function hadiahTeks(daftar) {
    let koin = 0;
    const ikan = new Map();
    daftar.forEach((ev) => {
      if (!ev || typeof ev !== "object") return;
      if (ev.kind === "coins") {
        koin += Math.max(0, Math.floor(Number(ev.amount) || 0));
      } else if (ev.kind === "fish") {
        const nama = String(ev.fishName || "Ikan").slice(0, 40);
        const qty = Math.max(1, Math.floor(Number(ev.qty) || 1));
        ikan.set(nama, (ikan.get(nama) || 0) + qty);
      }
    });
    const bagian = [];
    if (koin > 0) bagian.push(`+${koin.toLocaleString("id-ID")} coin`);
    Array.from(ikan.entries())
      .slice(0, 3)
      .forEach(([nama, qty]) => bagian.push(`${nama} x${qty}`));
    if (ikan.size > 3) bagian.push(`+${ikan.size - 3} ikan lain`);
    return bagian.length ? `Kamu dapat ${bagian.join(", ")}.` : "Kamu dapat hadiah baru.";
  }

  function bukaFishingDariHadiah() {
    const tab = document.querySelector('[data-page-tab="games"]');
    if (tab) tab.click();
    setTimeout(() => {
      const kartu = document.querySelector('[data-open-game="fishing"]');
      if (kartu) kartu.click();
    }, 80);
  }

  function tampilToastHadiah(teks) {
    const root = el("chat-toast-root");
    if (!root) return;
    const tombol = document.createElement("button");
    tombol.type = "button";
    tombol.className = "chat-toast";
    tombol.innerHTML = `
      <span class="chat-avatar chat-avatar-sm chat-toast-hadiah-icon" aria-hidden="true">🎁</span>
      <span class="chat-toast-isi">
        <strong>Hadiah buat kamu</strong>
        <small>${esc(teks)}</small>
      </span>`;
    tombol.addEventListener("click", () => {
      sembunyikanToastChat();
      bukaFishingDariHadiah();
    });
    root.innerHTML = "";
    root.appendChild(tombol);
    clearTimeout(chatToastTimer);
    chatToastTimer = setTimeout(sembunyikanToastChat, 8000);
  }

  function notifSistemHadiah(teks) {
    const isi = String(teks || "Kamu dapat hadiah baru.").slice(0, 160);
    const cap = window.Capacitor;
    if (cap && cap.isNativePlatform && cap.isNativePlatform()) {
      const LN = cap.Plugins && cap.Plugins.LocalNotifications;
      if (LN) {
        try {
          LN.checkPermissions()
            .then((izin) => (izin.display === "granted" ? izin : LN.requestPermissions()))
            .then((izin) => {
              if (izin.display !== "granted") return;
              return LN.schedule({
                notifications: [
                  {
                    id: Math.floor(Date.now() % 2147483647),
                    title: "Hadiah buat kamu 🎁",
                    body: isi,
                    schedule: { at: new Date(Date.now() + 600), allowWhileIdle: true },
                  },
                ],
              });
            })
            .catch(() => {});
        } catch (err) {}
        return;
      }
    }
    try {
      if (!notifBrowserAda() || Notification.permission !== "granted") return;
      let foto = "";
      try {
        foto = hadiahAbsen && typeof window.gameProfilFoto === "function" ? window.gameProfilFoto(Number(hadiahAbsen)) : "";
      } catch (err) {
        foto = "";
      }
      const notif = new Notification("Hadiah buat kamu 🎁", {
        body: isi,
        tag: `hadiah-${hadiahAbsen || ""}`,
        icon: foto || undefined,
      });
      notif.onclick = () => {
        try {
          window.focus();
        } catch (err) {}
        bukaFishingDariHadiah();
        notif.close();
      };
    } catch (err) {}
  }

  function prosesHadiah(absen, data) {
    const events = data && data.events && typeof data.events === "object" ? data.events : null;
    if (!events) return;
    const dilihat = new Set(hadiahDilihatBaca(absen));
    const baru = [];
    Object.keys(events).forEach((id) => {
      if (dilihat.has(id)) return;
      const ev = events[id];
      if (!ev || typeof ev !== "object") return;
      baru.push(Object.assign({ id }, ev));
      dilihat.add(id);
    });
    if (!baru.length) return;
    baru.sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
    hadiahDilihatSimpan(absen, Array.from(dilihat));
    const teks = hadiahTeks(baru);
    tampilToastHadiah(teks);
    notifSistemHadiah(teks);
    bunyi("resultReveal");
    try {
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    } catch (err) {}
  }

  function hentikanHadiah() {
    if (hadiahUnsub) {
      try {
        hadiahUnsub();
      } catch (err) {}
    }
    hadiahUnsub = null;
    hadiahAbsen = null;
  }

  function mulaiHadiah(absen) {
    const fsdb = dbChat();
    if (!fsdb) return;
    hentikanHadiah();
    hadiahAbsen = Number(absen);
    try {
      hadiahUnsub = fsdb
        .collection("hadiahNotif")
        .doc(String(hadiahAbsen))
        .onSnapshot(
          (snap) => {
            if (!snap || !snap.exists) return;
            prosesHadiah(hadiahAbsen, snap.data());
          },
          (err) => console.warn("Hadiah listener:", err)
        );
    } catch (err) {
      hadiahUnsub = null;
    }
  }

  function hadiahAkunBerubah(user) {
    const absen = user && user.absen ? Number(user.absen) : null;
    if (!absen) {
      hentikanHadiah();
      return;
    }
    if (hadiahUnsub && hadiahAbsen === absen) return;
    mulaiHadiah(absen);
  }

  window.hadiahAkunBerubah = hadiahAkunBerubah;

  function cekPesanBaru(daftar) {
    const hasil = [];
    const aku = chatUser ? Number(chatUser.absen) : 0;
    daftar.forEach((t) => {
      const lawan = lawanDari(t);
      const lastAt = Number(t.lastAt) || 0;
      const sudah = chatTahu.get(t.id) || 0;
      const dariLawan = Number(t.lastFrom) === lawan && lawan !== aku;
      if (chatTahuSiap && dariLawan && unreadDari(t) > 0 && lastAt > sudah && !sedangLihatThread(lawan)) {
        hasil.push({ lawan, teks: t.lastText || "" });
      }
      if (lastAt > sudah) chatTahu.set(t.id, lastAt);
    });
    chatTahuSiap = true;
    return hasil;
  }

  function chatNotifMasuk(daftar) {
    if (!daftar.length) return;
    const terakhir = daftar[daftar.length - 1];
    bunyi("notify");
    try {
      if (navigator.vibrate) navigator.vibrate(120);
    } catch (err) {}
    tampilToastChat(terakhir.lawan, terakhir.teks);
    if (document.visibilityState !== "visible") notifSistemChat(terakhir.lawan, terakhir.teks);
  }

  function renderBadge() {
    const badge = el("chat-tab-badge");
    if (!badge) return;
    const total = chatThreads.reduce((n, t) => n + unreadDari(t), 0);
    if (total > 0) {
      badge.textContent = total > 99 ? "99+" : String(total);
      badge.hidden = false;
    } else {
      badge.textContent = "";
      badge.hidden = true;
    }
  }

  function tampilkanChat() {
    const locked = el("chat-locked");
    const app = el("chat-app");
    if (!locked || !app) return;
    if (chatUser) {
      locked.hidden = true;
      app.hidden = false;
      return;
    }
    locked.hidden = false;
    app.hidden = true;
    locked.innerHTML = `
      <div class="streak-locked-card">
        <span class="streak-locked-icon" aria-hidden="true">💬</span>
        <h3>Login dulu buat chat</h3>
        <p>Chat privat cuma bisa dipakai akun siswa kelas. Setelah login, semua percakapanmu tersimpan dan bisa dibuka lagi kapan aja.</p>
        <button type="button" class="btn-primary" id="chat-btn-login">Login Sekarang</button>
      </div>`;
    const btn = el("chat-btn-login");
    if (btn) {
      btn.addEventListener("click", () => {
        const login = el("btn-show-login");
        if (login) login.click();
      });
    }
  }

  /* ---------------- AI Chat 7.3 ---------------- */

  function aiApi() {
    try {
      return window.geminiKelas73 || null;
    } catch (err) {
      return null;
    }
  }

  function aiSiap() {
    const api = aiApi();
    return !!(api && api.tersedia());
  }

  async function aiSiapkan(paksa) {
    if (aiSiap()) return true;
    const api = aiApi();
    if (!api || typeof api.muatPublik !== "function") return false;
    if (chatAiMemuat) return false;
    chatAiMemuat = true;
    chatAiError = "";
    renderRoomHead();
    renderAi();
    try {
      await api.muatPublik(paksa === true);
    } catch (err) {}
    chatAiMemuat = false;
    if (chatAiAktif) {
      const input = el("chat-input");
      if (input) input.disabled = !aiSiap();
    }
    renderRoomHead();
    renderAi();
    return aiSiap();
  }

  function aiMuat() {
    try {
      const raw = localStorage.getItem(AI_RIWAYAT_STORE);
      const arr = raw ? JSON.parse(raw) : [];
      chatAiPesan = Array.isArray(arr)
        ? arr
            .filter((m) => m && (m.role === "user" || m.role === "model") && typeof m.teks === "string")
            .slice(-AI_RIWAYAT_MAKS)
        : [];
    } catch (err) {
      chatAiPesan = [];
    }
  }

  function aiSimpan() {
    try {
      localStorage.setItem(AI_RIWAYAT_STORE, JSON.stringify(chatAiPesan.slice(-AI_RIWAYAT_MAKS)));
    } catch (err) {}
  }

  function aiSistem() {
    const d = AI_DATA_KELAS;
    return [
      `Kamu "AI Chat 7.3", asisten ramah untuk siswa kelas 7.3 di ${d.sekolah}.`,
      `Data kelas (tahun ajaran ${d.tahunAjaran}):`,
      `- Nama kelas: ${d.nama}`,
      `- Sekolah: ${d.sekolah}`,
      `- Jumlah siswa: ${d.jumlahSiswa} orang`,
      `- Wali kelas: ${d.waliKelas}`,
      `- Dibuat oleh: ${d.dibuatOleh}`,
      "",
      "Aturan:",
      "1. Pakai bahasa Indonesia santai dan ramah. Jawab ringkas (maksimal 6 kalimat) kecuali diminta detail.",
      "2. Soal fakta kelas, pakai data di atas saja. Kalau tidak ada di data, bilang belum tahu dan jangan mengarang.",
      `3. Kalau ditanya pembuat/owner, jawab dibuat oleh ${d.dibuatOleh}, lalu suruh buka profilnya di ${d.linkOwner}. Sebut link itu apa adanya dan jangan mengarang isi website-nya.`,
      "4. Boleh jadi teman curhat soal kelas atau kehidupan. Dengar dengan empati, jangan menghakimi, dan beri saran praktis yang positif.",
      `5. Kalau ceritanya berat (sedih banget, menyakiti diri, masalah keluarga besar), sarankan cerita ke wali kelas ${d.waliKelas}, orang tua, atau orang dewasa yang dipercaya.`,
      "6. Jangan minta atau menyimpan data pribadi sensitif seperti password, alamat rumah, atau nomor HP.",
      "7. Tolak dengan sopan topik 18+, kekerasan, atau hal berbahaya, lalu arahkan ke topik lain.",
      '8. Kalau ditanya "kamu AI apa", jawab kamu AI Chat 7.3 yang jalan pakai Gemini.',
    ].join("\n");
  }

  function aiBelumAktifHtml() {
    return `
      <div class="chat-ai-setup">
        <h4>AI Chat belum aktif</h4>
        <p>AI Chat 7.3 otomatis pakai key dari pengaturan Kisi Kisi. Kamu nggak perlu isi API key apa pun — tinggal tunggu admin menyalakan AI-nya.</p>
        <div class="chat-ai-actions">
          <button type="button" class="btn-primary" id="chat-ai-coba">Coba lagi</button>
        </div>
      </div>`;
  }

  function renderAi() {
    const wrap = el("chat-pesan");
    if (!wrap) return;
    const dekatBawah = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 110;
    let html = "";

    if (chatAiMemuat) {
      html += `<p class="chat-room-empty">Menghubungkan AI…</p>`;
    } else if (!aiSiap()) {
      html += aiBelumAktifHtml();
    }

    if (!chatAiPesan.length && aiSiap() && !chatAiMemuat) {
      html += `<p class="chat-room-empty">Halo! Aku AI Chat 7.3. Kamu bisa tanya soal kelas 7.3 atau curhat apa aja. Obrolan ini cuma tersimpan di HP kamu.</p>`;
    }

    chatAiPesan.forEach((m) => {
      const mine = m.role === "user";
      html += `
        <div class="chat-bubble-row ${mine ? "is-me" : "is-them"}">
          <div class="chat-bubble">
            <p>${esc(m.teks).replace(/\n/g, "<br>")}</p>
            <time>${esc(jamTeks(m.at))}</time>
          </div>
        </div>`;
    });

    if (chatAiSibuk) {
      html += `<div class="chat-ai-typing" aria-label="AI sedang mengetik"><span></span><span></span><span></span></div>`;
    }
    if (chatAiError) html += `<p class="chat-ai-error">${esc(chatAiError)}</p>`;

    wrap.innerHTML = html;
    if (dekatBawah || chatAiSibuk) {
      requestAnimationFrame(() => {
        wrap.scrollTop = wrap.scrollHeight;
      });
    }
  }

  async function bukaAi() {
    if (!chatUser) {
      tampilkanChat();
      return;
    }
    hentikanPesan();
    chatAktif = null;
    chatAiAktif = true;
    chatAiError = "";

    const list = el("chat-list-view");
    const room = el("chat-room-view");
    if (list) list.hidden = true;
    if (room) room.hidden = false;

    renderRoomHead();
    renderThreads();
    renderOrang();
    renderAi();

    const input = el("chat-input");
    if (input) {
      input.value = "";
      input.placeholder = "Tanya soal kelas atau curhat...";
      input.disabled = true;
      autoTinggi(input);
      try {
        input.focus({ preventScroll: true });
      } catch (err) {
        input.focus();
      }
    }
    bunyi("buttonClick");
    await aiSiapkan();
  }

  async function kirimAi(e) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (!chatAiAktif || chatAiSibuk || chatAiMemuat) return;
    const input = el("chat-input");
    const teks = String((input && input.value) || "").trim().slice(0, CHAT_PESAN_MAKS);
    if (!teks) return;

    if (!aiSiap() && !(await aiSiapkan(true))) {
      chatAiError = "AI Chat belum aktif. Minta admin memasang key Gemini di menu Kisi Kisi.";
      renderAi();
      return;
    }
    const api = aiApi();
    if (!api) return;

    chatAiPesan.push({ role: "user", teks, at: Date.now() });
    chatAiPesan = chatAiPesan.slice(-AI_RIWAYAT_MAKS);
    aiSimpan();
    if (input) {
      input.value = "";
      autoTinggi(input);
    }
    chatAiSibuk = true;
    chatAiError = "";
    renderAi();

    const riwayat = chatAiPesan
      .slice(0, -1)
      .slice(-20)
      .map((m) => ({ role: m.role, teks: m.teks }));

    try {
      const balas = await api.panggil([{ text: teks }], {
        system: aiSistem(),
        riwayat,
        temperature: 0.8,
        maxOutputTokens: 1200,
      });
      chatAiPesan.push({ role: "model", teks: balas, at: Date.now() });
      chatAiPesan = chatAiPesan.slice(-AI_RIWAYAT_MAKS);
      aiSimpan();
    } catch (err) {
      chatAiError = String((err && err.message) || err || "AI gagal membalas. Coba lagi.");
      bunyi("errorSound");
    } finally {
      chatAiSibuk = false;
      renderAi();
    }
  }

  function renderThreads() {
    const wrap = el("chat-threads");
    if (!wrap) return;
    const cari = ((el("chat-search") && el("chat-search").value) || "").trim().toLowerCase();
    const daftar = chatThreads
      .filter((t) => {
        if (!cari) return true;
        return namaSiswa(lawanDari(t)).toLowerCase().includes(cari);
      })
      .sort((a, b) => Number(b.lastAt || 0) - Number(a.lastAt || 0));

    if (!daftar.length) {
      wrap.innerHTML = `<p class="chat-empty">${
        cari ? "Nama itu belum ada di chat kamu." : "Belum ada chat. Pilih teman di bawah buat mulai ngobrol."
      }</p>`;
      return;
    }

    wrap.innerHTML = daftar
      .map((t) => {
        const lawan = lawanDari(t);
        const nama = namaSiswa(lawan);
        const unread = unreadDari(t);
        const aktif = chatAktif && Number(chatAktif.absen) === lawan;
        return `
          <button type="button" class="chat-thread ${aktif ? "is-aktif" : ""}" data-chat-thread="${lawan}">
            ${avatarHtml(lawan, nama)}
            <span class="chat-thread-main">
              <strong>${esc(nama)}</strong>
              <small>${esc(String(t.lastText || "Chat baru").slice(0, 90))}</small>
            </span>
            <span class="chat-thread-side">
              <time>${esc(waktuTeks(t.lastAt))}</time>
              ${unread ? `<span class="chat-unread">${unread > 99 ? "99+" : unread}</span>` : ""}
            </span>
          </button>`;
      })
      .join("");
  }

  function daftarSiswa() {
    try {
      return typeof dataSiswa !== "undefined" && Array.isArray(dataSiswa) ? dataSiswa : [];
    } catch (err) {
      return [];
    }
  }

  function renderOrang() {
    const wrap = el("chat-orang");
    if (!wrap) return;
    if (!chatUser) {
      wrap.innerHTML = "";
      return;
    }
    const cari = ((el("chat-search") && el("chat-search").value) || "").trim().toLowerCase();
    const aku = Number(chatUser.absen);
    const daftar = daftarSiswa()
      .filter((s) => Number(s.absen) !== aku)
      .filter((s) => !cari || namaSiswa(s.absen).toLowerCase().includes(cari))
      .sort((a, b) => Number(a.absen) - Number(b.absen));

    if (!daftar.length) {
      wrap.innerHTML = `<p class="chat-empty">Nama teman gak ketemu.</p>`;
      return;
    }

    wrap.innerHTML = daftar
      .map((s) => {
        const nama = namaSiswa(s.absen);
        const aktif = chatAktif && Number(chatAktif.absen) === Number(s.absen);
        return `
          <button type="button" class="chat-orang-card ${aktif ? "is-aktif" : ""}" data-chat-orang="${s.absen}">
            ${avatarHtml(s.absen, nama, "chat-avatar-sm")}
            <span class="chat-orang-nama">${esc(nama)}</span>
            <span class="chat-orang-absen">${String(s.absen).padStart(2, "0")}</span>
          </button>`;
      })
      .join("");
  }

  function hentikanThreads() {
    if (chatUnsubThreads) {
      try {
        chatUnsubThreads();
      } catch (err) {}
      chatUnsubThreads = null;
    }
  }

  function hentikanPesan() {
    if (chatUnsubPesan) {
      try {
        chatUnsubPesan();
      } catch (err) {}
      chatUnsubPesan = null;
    }
  }

  function mulaiThreads() {
    hentikanThreads();
    const fs = dbChat();
    if (!fs || !chatUser) {
      chatThreads = [];
      renderThreads();
      renderBadge();
      return;
    }
    const absen = Number(chatUser.absen);
    try {
      chatUnsubThreads = fs
        .collection("chatThreads")
        .where("peserta", "array-contains", absen)
        .limit(CHAT_THREAD_MAKS)
        .onSnapshot(
          (snap) => {
            chatThreads = [];
            snap.forEach((doc) => {
              chatThreads.push({ id: doc.id, ...(doc.data() || {}) });
            });
            const baru = cekPesanBaru(chatThreads);
            renderThreads();
            renderBadge();
            if (chatAktif) renderRoomHead();
            if (baru.length) chatNotifMasuk(baru);
          },
          (err) => {
            console.warn("Chat pakai mode terbatas:", err.code || err.message);
            chatThreads = [];
            renderThreads();
            renderBadge();
            tampilNotice("Chat belum tersambung. Rules Firestore terbaru belum terpasang.", true);
          }
        );
    } catch (err) {
      console.warn("Chat gagal dimulai:", err);
      chatThreads = [];
      renderThreads();
      renderBadge();
    }
  }

  function renderRoomHead() {
    if (chatAiAktif) {
      const av = el("chat-room-avatar");
      if (av) {
        av.innerHTML = "&#10024;";
        av.style.setProperty("--chat-hue", "150");
      }
      const judul = el("chat-room-nama");
      if (judul) judul.textContent = "AI Chat 7.3";
      const status = el("chat-room-status");
      if (status) {
        status.textContent = chatAiMemuat
          ? "Asisten kelas · menghubungkan..."
          : aiSiap()
            ? "Asisten kelas · siap bantu"
            : "Asisten kelas · belum aktif";
      }
      return;
    }
    if (!chatAktif) return;
    const nama = namaSiswa(chatAktif.absen);
    const av = el("chat-room-avatar");
    if (av) {
      av.innerHTML = avatarInner(chatAktif.absen, nama);
      av.style.setProperty("--chat-hue", String(hue(chatAktif.absen)));
    }
    const judul = el("chat-room-nama");
    if (judul) judul.textContent = nama;
    const status = el("chat-room-status");
    if (status) status.textContent = `Percakapan privat · absen ${chatAktif.absen}`;
  }

  function resetUnread() {
    const fs = dbChat();
    if (!fs || !chatUser || !chatAktif) return;
    const id = idThread(chatUser.absen, chatAktif.absen);
    const t = chatThreads.find((x) => x.id === id);
    if (!t || unreadDari(t) <= 0) return;
    const aku = String(Number(chatUser.absen));
    const ref = fs.collection("chatThreads").doc(id);
    fs.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data() || {};
      const unread = { ...(data.unread || {}) };
      if (!Number(unread[aku])) return;
      unread[aku] = 0;
      tx.set(ref, { unread }, { merge: true });
    }).catch(() => {});
  }

  function bukaRuang(absenTeman) {
    if (!chatUser) {
      tampilkanChat();
      return;
    }
    const lawan = Number(absenTeman);
    if (!lawan || lawan === Number(chatUser.absen)) return;

    hentikanPesan();
    chatAiAktif = false;
    chatAiError = "";
    chatAktif = { absen: lawan };
    const list = el("chat-list-view");
    const room = el("chat-room-view");
    if (list) list.hidden = true;
    if (room) room.hidden = false;
    renderRoomHead();
    renderThreads();
    renderOrang();
    sembunyikanNotice();
    langgananPesan();
    resetUnread();

    const input = el("chat-input");
    if (input) {
      input.disabled = false;
      input.placeholder = "Tulis pesan...";
      input.value = "";
      autoTinggi(input);
      try {
        input.focus({ preventScroll: true });
      } catch (err) {
        input.focus();
      }
    }
    bunyi("buttonClick");
  }

  function tutupRuang() {
    hentikanPesan();
    chatAktif = null;
    chatAiAktif = false;
    chatAiError = "";
    const input = el("chat-input");
    if (input) {
      input.disabled = false;
      input.placeholder = "Tulis pesan...";
    }
    const list = el("chat-list-view");
    const room = el("chat-room-view");
    if (list) list.hidden = false;
    if (room) room.hidden = true;
    renderThreads();
    renderOrang();
    bunyi("buttonClick");
  }

  function langgananPesan() {
    hentikanPesan();
    const fs = dbChat();
    if (!fs || !chatUser || !chatAktif) return;
    const id = idThread(chatUser.absen, chatAktif.absen);
    try {
      chatUnsubPesan = fs
        .collection("chatMessages")
        .where("threadId", "==", id)
        .limit(CHAT_RIWAYAT_MAKS)
        .onSnapshot(
          (snap) => {
            const list = [];
            snap.forEach((doc) => list.push(doc.data() || {}));
            list.sort((a, b) => Number(a.at || 0) - Number(b.at || 0));
            renderPesan(list);
            if (chatAktif) resetUnread();
          },
          (err) => {
            console.warn("Pesan chat gagal dimuat:", err.code || err.message);
            const wrap = el("chat-pesan");
            if (wrap) wrap.innerHTML = `<p class="chat-room-empty">Gagal memuat pesan. Cek koneksi, lalu buka lagi.</p>`;
          }
        );
    } catch (err) {
      console.warn("Chat pesan gagal dimulai:", err);
    }
  }

  function renderPesan(list) {
    const wrap = el("chat-pesan");
    if (!wrap) return;
    const dekatBawah = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 110;
    const aku = Number(chatUser.absen);
    let html = "";
    let hariTerakhir = "";

    list.forEach((m) => {
      const waktu = Number(m.at) || 0;
      const hari = new Date(waktu).toDateString();
      if (hari !== hariTerakhir) {
        hariTerakhir = hari;
        html += `<div class="chat-day"><span>${esc(hariTeks(waktu))}</span></div>`;
      }
      const kirimSendiri = Number(m.from) === aku;
      html += `
        <div class="chat-bubble-row ${kirimSendiri ? "is-me" : "is-them"}">
          <div class="chat-bubble">
            <p>${esc(m.teks || "").replace(/\n/g, "<br>")}</p>
            <time>${esc(jamTeks(waktu))}</time>
          </div>
        </div>`;
    });

    if (!list.length) html = `<p class="chat-room-empty">Belum ada pesan. Sapa dulu yuk 👋</p>`;
    wrap.innerHTML = html;
    if (dekatBawah) {
      requestAnimationFrame(() => {
        wrap.scrollTop = wrap.scrollHeight;
      });
    }
  }

  async function kirimPesan(e) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (!chatUser || !chatAktif) return;
    const input = el("chat-input");
    const teks = String((input && input.value) || "").trim().slice(0, CHAT_PESAN_MAKS);
    if (!teks) {
      tampilNotice("Tulis pesan dulu ya.", true);
      return;
    }
    const fs = dbChat();
    if (!fs) {
      tampilNotice("Chat butuh koneksi internet.", true);
      return;
    }

    const aku = Number(chatUser.absen);
    const lawan = Number(chatAktif.absen);
    const id = idThread(aku, lawan);
    const threadRef = fs.collection("chatThreads").doc(id);
    const now = Date.now();

    try {
      await fs.runTransaction(async (tx) => {
        const snap = await tx.get(threadRef);
        const lama = snap.exists ? snap.data() || {} : {};
        const unread = { ...(lama.unread || {}) };
        unread[String(aku)] = 0;
        unread[String(lawan)] = (Number(unread[String(lawan)]) || 0) + 1;
        tx.set(
          threadRef,
          {
            id,
            peserta: [Math.min(aku, lawan), Math.max(aku, lawan)],
            lastText: teks.slice(0, 90),
            lastAt: now,
            lastFrom: aku,
            unread,
            updatedAt: now,
          },
          { merge: true }
        );
        tx.set(fs.collection("chatMessages").doc(), {
          threadId: id,
          from: aku,
          to: lawan,
          nama: String(namaSiswa(aku)).slice(0, 60),
          teks,
          at: now,
        });
      });
      if (input) {
        input.value = "";
        autoTinggi(input);
      }
      sembunyikanNotice();
    } catch (err) {
      console.error("Gagal kirim chat:", err);
      tampilNotice("Pesan gagal terkirim. Cek koneksi atau rules Firestore terbaru.", true);
      bunyi("errorSound");
    }
  }

  function autoTinggi(area) {
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight || 44, 120)}px`;
  }

  function chatBuka() {
    if (!chatUser) {
      tampilkanChat();
      renderBadge();
      return;
    }
    tampilkanChat();
    if (!chatUnsubThreads) mulaiThreads();
    renderThreads();
    renderOrang();
    renderBadge();
    perbaruiBarisNotif();
    mintaIzinNotifChat();
    sembunyikanToastChat();
    if (chatAiAktif) renderAi();
  }

  function chatAkunBerubah(user) {
    const absenBaru = user && user.absen ? Number(user.absen) : null;
    const absenLama = chatUser ? Number(chatUser.absen) : null;
    chatUser = absenBaru ? { ...user, absen: absenBaru } : null;

    if (!chatUser) {
      hentikanThreads();
      hentikanPesan();
      chatThreads = [];
      chatAktif = null;
      chatAiAktif = false;
      chatAiError = "";
      chatTahu.clear();
      chatTahuSiap = false;
      sembunyikanToastChat();
      perbaruiBarisNotif();
      const list = el("chat-list-view");
      const room = el("chat-room-view");
      if (list) list.hidden = false;
      if (room) room.hidden = true;
      tampilkanChat();
      renderThreads();
      renderOrang();
      renderBadge();
      return;
    }

    if (absenLama !== absenBaru) {
      hentikanPesan();
      chatAktif = null;
      chatAiAktif = false;
      chatAiError = "";
      chatTahu.clear();
      chatTahuSiap = false;
      sembunyikanToastChat();
      const list = el("chat-list-view");
      const room = el("chat-room-view");
      if (list) list.hidden = false;
      if (room) room.hidden = true;
    }

    tampilkanChat();
    renderOrang();
    perbaruiBarisNotif();
    if (absenLama !== absenBaru || !chatUnsubThreads) mulaiThreads();
    else renderThreads();
    renderBadge();
  }

  function pasangEvent() {
    if (chatTerpasang) return;
    chatTerpasang = true;

    const search = el("chat-search");
    if (search) {
      search.addEventListener("input", () => {
        renderThreads();
        renderOrang();
      });
    }

    const app = el("chat-app");
    if (app) {
      app.addEventListener("click", (e) => {
        const target = e.target;
        if (target.closest("#chat-ai-open")) {
          bukaAi();
          return;
        }
        if (target.closest("#chat-ai-coba")) {
          aiSiapkan(true);
          return;
        }
        const thread = target.closest("[data-chat-thread]");
        if (thread) {
          bukaRuang(thread.getAttribute("data-chat-thread"));
          return;
        }
        const orang = target.closest("[data-chat-orang]");
        if (orang) {
          bukaRuang(orang.getAttribute("data-chat-orang"));
          return;
        }
        if (target.closest("#btn-chat-back")) tutupRuang();
      });
    }

    const form = el("form-chat");
    if (form) {
      form.addEventListener("submit", (e) => {
        if (chatAiAktif) kirimAi(e);
        else kirimPesan(e);
      });
    }

    const notifBtn = el("btn-chat-notif");
    if (notifBtn) {
      notifBtn.addEventListener("click", async () => {
        if (!notifBrowserAda()) {
          tampilNotice("Browser ini belum mendukung notifikasi.", true);
          return;
        }
        let izin = "denied";
        try {
          izin = await Notification.requestPermission();
        } catch (err) {}
        perbaruiBarisNotif();
        if (izin === "granted") {
          tampilNotice("Notifikasi chat aktif. Kalau ada pesan masuk, langsung muncul pemberitahuan.", false);
          bunyi("resultReveal");
        } else {
          tampilNotice("Izin notifikasi belum aktif. Cek pengaturan browser ya.", true);
        }
      });
    }

    const input = el("chat-input");
    if (input) {
      input.addEventListener("input", () => autoTinggi(input));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          if (chatAiAktif) kirimAi();
          else kirimPesan();
        }
      });
    }

    const tab = document.querySelector('[data-page-tab="chat"]');
    if (tab) tab.addEventListener("click", chatBuka);
  }

  function initChat() {
    pasangEvent();
    aiMuat();
    if (typeof currentUser !== "undefined" && currentUser) chatAkunBerubah(currentUser);
    else chatAkunBerubah(null);
  }

  window.chatAkunBerubah = chatAkunBerubah;
  window.chatBuka = chatBuka;
  window.chatProfilBerubah = function () {
    if (!chatUser) return;
    renderThreads();
    renderOrang();
    renderRoomHead();
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initChat);
  else initChat();
})();
