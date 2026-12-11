/**
 * Telefon în dashboard: se conectează la FreePBX prin WebRTC (SIP peste WSS),
 * ca să nu mai fie nevoie de MicroSIP. Folosește biblioteca JsSIP (jssip.min.js).
 *
 * Datele de conectare se păstrează doar în acest browser (localStorage).
 */
const Phone = (() => {
  const CFG_KEY = "itc-phone";
  const LOG_KEY = "itc-calls";
  const CONTACTS_KEY = "itc-contacts";
  let cfg = read(CFG_KEY, {});
  let ua = null;
  let session = null;
  let ring = null;
  const listeners = new Set();
  const state = { status: "off", error: "", call: null };

  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
      return fallback;
    }
  }
  const emit = () => listeners.forEach((f) => f(state));
  const set = (p) => {
    Object.assign(state, p);
    emit();
  };
  const upd = (p) => {
    if (state.call) {
      Object.assign(state.call, p);
      emit();
    }
  };

  // ---------- Audio ----------
  let audioEl = null;
  function audio() {
    if (!audioEl) {
      audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      document.body.appendChild(audioEl);
    }
    return audioEl;
  }
  // Sonerie generată în browser (fără fișiere audio)
  function startRing() {
    stopRing();
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const beep = () => {
        [0, 0.45].forEach((t) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.frequency.value = 440;
          o.connect(g);
          g.connect(ctx.destination);
          const s = ctx.currentTime + t;
          g.gain.setValueAtTime(0.0001, s);
          g.gain.exponentialRampToValueAtTime(0.25, s + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, s + 0.38);
          o.start(s);
          o.stop(s + 0.4);
        });
      };
      beep();
      ring = { ctx, timer: setInterval(beep, 3000) };
    } catch {}
  }
  function stopRing() {
    if (!ring) return;
    clearInterval(ring.timer);
    ring.ctx.close().catch(() => {});
    ring = null;
  }

  // ---------- Conexiune ----------
  const configured = () => !!(cfg.wss && cfg.domain && cfg.ext && cfg.password);
  const pcConfig = () => ({ iceServers: [{ urls: cfg.stun || "stun:stun.l.google.com:19302" }] });

  function connect() {
    disconnect(true);
    if (!configured()) return set({ status: "off", error: "Completează datele centralei în Setări → Telefon." });
    if (typeof JsSIP === "undefined") return set({ status: "error", error: "Biblioteca de telefonie nu s-a încărcat. Reîncarcă pagina." });
    try {
      const socket = new JsSIP.WebSocketInterface(cfg.wss);
      ua = new JsSIP.UA({
        sockets: [socket],
        uri: `sip:${cfg.ext}@${cfg.domain}`,
        password: cfg.password,
        display_name: cfg.name || cfg.ext,
        register: true,
        session_timers: false,
        user_agent: "Dashboard ITC",
      });
    } catch (e) {
      return set({ status: "error", error: "Date de conectare invalide: " + e.message });
    }
    set({ status: "connecting", error: "" });
    ua.on("disconnected", () => {
      if (state.status !== "off")
        set({ status: "error", error: `Nu mă pot conecta la ${cfg.wss}. Verifică adresa, portul 8089, certificatul și dacă ești în rețeaua firmei.` });
    });
    ua.on("registered", () => set({ status: "online", error: "" }));
    ua.on("registrationFailed", (e) =>
      set({ status: "error", error: /Authentication|Forbidden/i.test(e.cause) ? "Interior sau parolă greșită." : "Centrala a refuzat înregistrarea: " + e.cause })
    );
    ua.on("newRTCSession", (e) => onSession(e.session, e.originator));
    ua.start();
  }

  function disconnect(silent) {
    if (ua) {
      const u = ua;
      ua = null;
      state.status = "off";
      try {
        u.stop();
      } catch {}
    }
    if (!silent) set({ status: "off", error: "" });
  }

  // ---------- Apeluri ----------
  const remoteNumber = (s) => (s.remote_identity && s.remote_identity.uri && s.remote_identity.uri.user) || "necunoscut";
  const clean = (n) => String(n || "").replace(/[^\d*#+]/g, "");

  function call(number) {
    const n = clean(number);
    if (!n) throw new Error("Introdu un număr.");
    if (!ua || state.status !== "online") throw new Error("Telefonul nu e conectat la centrală.");
    if (session) throw new Error("Ai deja un apel în desfășurare.");
    ua.call(`sip:${n}@${cfg.domain}`, {
      mediaConstraints: { audio: true, video: false },
      pcConfig: pcConfig(),
      rtcOfferConstraints: { offerToReceiveAudio: true, offerToReceiveVideo: false },
    });
  }

  function onSession(s, originator) {
    if (originator === "remote" && cfg.dnd) {
      s.terminate({ status_code: 486, reason_phrase: "Busy Here" });
      log({ dir: "in", number: remoteNumber(s), name: s.remote_identity.display_name || nameFor(remoteNumber(s)), at: Date.now(), dur: 0, missed: true, cause: "DND" });
      return;
    }
    if (session) {
      // ocupat: respinge al doilea apel și îl trece ca pierdut
      if (originator === "remote") {
        s.terminate({ status_code: 486, reason_phrase: "Busy Here" });
        log({ dir: "in", number: remoteNumber(s), name: s.remote_identity.display_name || "", at: Date.now(), dur: 0, missed: true });
      }
      return;
    }
    session = s;
    const dir = originator === "local" ? "out" : "in";
    const num = remoteNumber(s);
    const rec = { dir, number: num, name: nameFor(num) || s.remote_identity.display_name || "", at: Date.now(), dur: 0, missed: dir === "in" };
    set({ call: { dir, number: rec.number, name: rec.name, state: dir === "in" ? "ringing" : "calling", muted: false, held: false, start: null } });
    if (dir === "in") {
      if (cfg.autoAnswer) setTimeout(answer, 800);
      else startRing();
      notifyIncoming(rec);
    }

    const attach = (pc) =>
      pc.addEventListener("track", (ev) => {
        audio().srcObject = ev.streams[0];
        audio().play().catch(() => {});
      });
    if (s.connection) attach(s.connection);
    s.on("peerconnection", (e) => attach(e.peerconnection));
    s.on("progress", () => dir === "out" && upd({ state: "ringing" }));
    const active = () => {
      stopRing();
      rec.missed = false;
      if (!state.call || !state.call.start) upd({ state: "active", start: Date.now() });
    };
    s.on("accepted", active);
    s.on("confirmed", active);
    s.on("hold", () => upd({ held: true }));
    s.on("unhold", () => upd({ held: false }));
    s.on("muted", () => upd({ muted: true }));
    s.on("unmuted", () => upd({ muted: false }));
    const end = (e) => {
      stopRing();
      stopRecording();
      if (state.call && state.call.start) rec.dur = Math.round((Date.now() - state.call.start) / 1000);
      rec.cause = e && e.cause;
      if (dir === "out" && !rec.dur) rec.failed = true;
      log(rec);
      session = null;
      set({ call: null });
    };
    s.on("ended", end);
    s.on("failed", end);
  }

  function notifyIncoming(rec) {
    if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const n = new Notification("Apel de la " + (rec.name || rec.number), { body: "Deschide dashboard-ul ca să răspunzi.", icon: "logo-mark.png", tag: "itc-call" });
      n.onclick = () => window.focus();
    } catch {}
  }

  const answer = () => {
    if (session && state.call && state.call.dir === "in" && state.call.state === "ringing")
      session.answer({ mediaConstraints: { audio: true, video: false }, pcConfig: pcConfig() });
  };
  const hangup = () => {
    try {
      session && session.terminate();
    } catch {}
  };
  const toggleMute = () => session && (state.call.muted ? session.unmute({ audio: true }) : session.mute({ audio: true }));
  const toggleHold = () => session && (state.call.held ? session.unhold() : session.hold());
  const dtmf = (t) => {
    try {
      session && session.sendDTMF(t);
    } catch {}
  };
  const transfer = (n) => {
    if (session && clean(n)) session.refer(`sip:${clean(n)}@${cfg.domain}`);
  };

  // ---------- Înregistrare apel ----------
  let recorder = null;
  function startRecording() {
    if (!session || !session.connection || recorder) return;
    try {
      const pc = session.connection;
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const dest = ctx.createMediaStreamDestination();
      const tracks = [...pc.getSenders(), ...pc.getReceivers()].map((x) => x.track).filter((t) => t && t.kind === "audio");
      tracks.forEach((t) => ctx.createMediaStreamSource(new MediaStream([t])).connect(dest));
      const chunks = [];
      const mr = new MediaRecorder(dest.stream);
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const who = state.call ? state.call.number : "apel";
      mr.onstop = () => {
        ctx.close().catch(() => {});
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const a = document.createElement("a");
        const d = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        a.href = URL.createObjectURL(blob);
        a.download = `inregistrare-${who}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
      mr.start(1000);
      recorder = mr;
      upd({ recording: true });
    } catch (e) {
      console.warn("Înregistrarea nu a pornit:", e);
    }
  }
  function stopRecording() {
    if (!recorder) return;
    try {
      recorder.stop();
    } catch {}
    recorder = null;
    upd({ recording: false });
  }
  const toggleRecord = () => (recorder ? stopRecording() : startRecording());

  // ---------- Contacte ----------
  const digits = (n) => String(n || "").replace(/\D/g, "");
  const key9 = (n) => digits(n).slice(-9);
  const contacts = () => read(CONTACTS_KEY, []);
  const saveContacts = (list) => {
    localStorage.setItem(CONTACTS_KEY, JSON.stringify(list));
    emit();
  };
  function nameFor(number) {
    const k = key9(number);
    if (!k) return "";
    const c = contacts().find((c) => [c.number, c.mobile, c.phone].some((n) => n && (key9(n) === k || digits(n) === digits(number))));
    return c ? c.name : "";
  }
  function upsertContact(c) {
    const list = contacts();
    if (!c.id) c.id = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const i = list.findIndex((x) => x.id === c.id);
    if (i >= 0) list[i] = c;
    else list.push(c);
    saveContacts(list);
    return c;
  }
  const deleteContact = (id) => saveContacts(contacts().filter((c) => c.id !== id));

  // ---------- Import din MicroSIP ----------
  function parseIni(text) {
    const out = {};
    let sec = null;
    text.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\[(.+)\]$/);
      if (m) {
        sec = out[m[1]] = {};
        return;
      }
      const i = line.indexOf("=");
      if (sec && i > 0) sec[line.slice(0, i)] = line.slice(i + 1);
    });
    return out;
  }
  async function readText(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const utf16 = (buf[0] === 0xff && buf[1] === 0xfe) || (buf.length > 3 && buf[1] === 0 && buf[3] === 0);
    return new TextDecoder(utf16 ? "utf-16le" : "utf-8").decode(buf).replace(/^\uFEFF/, "");
  }
  /** Importă fișierele MicroSIP (Contacts.xml și/sau MicroSIP.ini). Parola NU se importă. */
  async function importMicroSIP(files) {
    const res = { contacts: 0, calls: 0, account: null };
    for (const f of files) {
      const text = await readText(f);
      if (/<contacts/i.test(text)) {
        const doc = new DOMParser().parseFromString(text, "application/xml");
        const list = contacts();
        const known = new Set(list.map((c) => key9(c.number) + "|" + c.name));
        doc.querySelectorAll("contact").forEach((el) => {
          const g = (a) => (el.getAttribute(a) || "").trim();
          const c = {
            name: g("name") || [g("firstname"), g("lastname")].filter(Boolean).join(" ") || g("number"),
            number: g("number"),
            mobile: g("mobile"),
            phone: g("phone"),
            email: g("email"),
            comment: [g("comment"), g("info")].filter(Boolean).join(" "),
            starred: g("starred") === "1",
          };
          if (!c.number && !c.mobile && !c.phone) return;
          const k = key9(c.number) + "|" + c.name;
          if (known.has(k)) return;
          known.add(k);
          c.id = "c" + Math.random().toString(36).slice(2, 10);
          list.push(c);
          res.contacts++;
        });
        saveContacts(list);
      } else if (/\[Account1\]|\[Calls\]/.test(text)) {
        const ini = parseIni(text);
        const acc = ini.Account1 || {};
        if (acc.server || acc.domain) {
          res.account = { domain: acc.domain || acc.server, ext: acc.username || acc.authID || "", name: acc.displayName || acc.label || "" };
        }
        const calls = Object.values(ini.Calls || {})
          .map((v) => {
            const [number, name, type, ts, dur, info] = v.split(";");
            if (!number || !ts) return null;
            const t = Number(type);
            return {
              dir: t === 0 ? "out" : "in",
              number,
              name: name && !/^[\w.-]+:\d+$/.test(name) ? name : "",
              at: Number(ts) * 1000,
              dur: Number(dur) || 0,
              missed: t === 2,
              elsewhere: t === 3,
              failed: t === 0 && !(Number(dur) > 0) && info !== "Call Ended",
              cause: info,
              imported: true,
            };
          })
          .filter(Boolean);
        if (calls.length) {
          const cur = history();
          const seen = new Set(cur.map((c) => c.at + "|" + c.number));
          const add = calls.filter((c) => !seen.has(c.at + "|" + c.number));
          localStorage.setItem(LOG_KEY, JSON.stringify([...cur, ...add].sort((a, b) => b.at - a.at).slice(0, 1500)));
          res.calls = add.length;
        }
      }
    }
    emit();
    return res;
  }

  // ---------- Istoric ----------
  const history = () => read(LOG_KEY, []);
  function log(rec) {
    const l = history();
    l.unshift(rec);
    localStorage.setItem(LOG_KEY, JSON.stringify(l.slice(0, 1500)));
    emit();
  }
  function clearHistory() {
    localStorage.removeItem(LOG_KEY);
    emit();
  }

  return {
    connect,
    disconnect: () => disconnect(false),
    call,
    answer,
    hangup,
    toggleMute,
    toggleHold,
    dtmf,
    transfer,
    toggleRecord,
    contacts,
    upsertContact,
    deleteContact,
    nameFor,
    importMicroSIP,
    history,
    clearHistory,
    configured,
    getConfig: () => ({ ...cfg }),
    saveConfig(c) {
      cfg = { ...cfg, ...c };
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    },
    onChange: (f) => listeners.add(f),
    state: () => state,
  };
})();
