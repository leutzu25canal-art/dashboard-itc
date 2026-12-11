/**
 * Stratul de date al dashboard-ului.
 *
 * - Articolele și setările se păstrează în localStorage.
 * - Imaginile se păstrează în IndexedDB (au loc multe, nu doar câțiva MB).
 *
 * Când adăugăm backend-ul, înlocuim doar funcțiile de aici cu apeluri
 * către API — restul aplicației rămâne neschimbat.
 */
const Store = (() => {
  const KEY = "itc-dashboard-v2";
  const OLD_KEY = "itc-dashboard-v1";

  const DEFAULT_SERVICES = [
    "Mentenanță IT",
    "Externalizare IT",
    "Audit IT gratuit",
    "Microsoft 365",
    "Dezvoltare web și hosting",
    "Cablare structurată",
    "e-Factura",
    "Securitate IT",
    "Cloud și backup",
  ];

  const defaults = () => ({
    company: {
      name: "IT&C TECH",
      website: "www.itc-tech.ro",
      phone: "031 433 73 60",
      email: "office@itc-tech.ro",
    },
    services: [...DEFAULT_SERVICES],
    channels: ["Facebook", "Instagram"],
    ai: { apiKey: "", model: "claude-sonnet-5-5" },
    brand: { primary: "#1b2f6b", accent: "#2f6bff", style: "albastru", format: "1:1", logoId: null },
    meta: { appId: "", pageId: "", pageName: "", igId: "", igUsername: "" },
    pinHash: "",
    usedHooks: [],
    articles: [],
    activity: [],
  });

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const st = { ...defaults(), ...JSON.parse(raw) };
        // culorile vechi implicite -> culorile IT&C TECH
        if (st.brand && st.brand.primary === "#1d4ed8" && st.brand.accent === "#06b6d4") st.brand = { ...st.brand, primary: "#1b2f6b", accent: "#2f6bff" };
        return st;
      }
      const old = localStorage.getItem(OLD_KEY);
      if (old) {
        const o = JSON.parse(old);
        const s = defaults();
        s.articles = (o.articles || []).map((a) => ({
          ...a,
          text: a.content || a.excerpt || "",
          hashtags: (a.tags || []).map((t) => "#" + t).join(" "),
        }));
        return s;
      }
    } catch (e) {
      console.warn("Nu am putut citi datele salvate:", e);
    }
    return defaults();
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Nu am putut salva datele:", e);
    }
  }

  function log(text) {
    state.activity.unshift({ text, at: new Date().toISOString() });
    state.activity = state.activity.slice(0, 40);
  }

  // ---------- Imagini (IndexedDB) ----------
  let dbPromise;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open("itc-dashboard-images", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("images");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction("images", mode);
      const req = fn(tx.objectStore("images"));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
    });
  }
  const urlCache = {};

  // Micșorează imaginea la max 1440px și o salvează ca JPEG.
  function compress(file, maxSide = 1440, quality = 0.9) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const src = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(src);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("Conversie eșuată"))), "image/jpeg", quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(src);
        reject(new Error("Fișierul nu este o imagine validă"));
      };
      img.src = src;
    });
  }

  const Images = {
    async save(file) {
      const blob = await compress(file);
      const id = "img_" + uid();
      await idb("readwrite", (s) => s.put(blob, id));
      return id;
    },
    async url(id) {
      if (!id) return "";
      if (urlCache[id]) return urlCache[id];
      const blob = await idb("readonly", (s) => s.get(id));
      if (!blob) return "";
      urlCache[id] = URL.createObjectURL(blob);
      return urlCache[id];
    },
    async blob(id) {
      return id ? idb("readonly", (s) => s.get(id)) : null;
    },
    async remove(id) {
      if (!id) return;
      if (urlCache[id]) URL.revokeObjectURL(urlCache[id]);
      delete urlCache[id];
      await idb("readwrite", (s) => s.delete(id));
    },
    async saveBlob(blob) {
      const id = "img_" + uid();
      await idb("readwrite", (s) => s.put(blob, id));
      return id;
    },
    async putBlob(id, blob) {
      await idb("readwrite", (s) => s.put(blob, id));
    },
  };

  const blobToDataURL = (b) =>
    new Promise((r) => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result);
      fr.readAsDataURL(b);
    });

  return {
    uid,
    Images,
    // Setări
    getSettings: () => ({
      company: { ...state.company },
      services: [...state.services],
      ai: { ...state.ai },
      channels: [...state.channels],
      brand: { ...defaults().brand, ...state.brand },
      meta: { ...defaults().meta, ...state.meta },
    }),
    saveBrand(b) {
      state.brand = { ...state.brand, ...b };
      save();
    },
    saveMeta(m) {
      state.meta = { ...state.meta, ...m };
      save();
    },
    getPinHash: () => state.pinHash || "",
    setPinHash(h) {
      state.pinHash = h;
      save();
    },
    getUsedHooks: () => [...(state.usedHooks || [])],
    addUsedHook(h) {
      if (!h) return;
      state.usedHooks = [h, ...(state.usedHooks || []).filter((x) => x !== h)].slice(0, 60);
      save();
    },
    saveCompany(c) {
      state.company = { ...state.company, ...c };
      save();
    },
    saveServices(list) {
      state.services = list;
      save();
    },
    saveAI(ai) {
      state.ai = { ...state.ai, ...ai };
      save();
    },
    getChannels: () => [...state.channels],
    addChannel(name) {
      if (!state.channels.includes(name)) {
        state.channels.push(name);
        log(`Canal adăugat: ${name}`);
        save();
      }
    },
    removeChannel(name) {
      state.channels = state.channels.filter((c) => c !== name);
      log(`Canal eliminat: ${name}`);
      save();
    },
    // Articole
    getArticles: () => [...state.articles],
    getArticle: (id) => state.articles.find((a) => a.id === id),
    saveArticle(article, logText) {
      article.updatedAt = new Date().toISOString();
      const i = article.id ? state.articles.findIndex((a) => a.id === article.id) : -1;
      if (i >= 0) {
        state.articles[i] = article;
        if (logText !== false) log(logText || `Articol actualizat: „${article.title}”`);
      } else {
        article.id = uid();
        article.createdAt = article.updatedAt;
        state.articles.unshift(article);
        log(logText || `Articol creat: „${article.title}”`);
      }
      save();
      return article;
    },
    async deleteArticle(id) {
      const a = state.articles.find((x) => x.id === id);
      state.articles = state.articles.filter((x) => x.id !== id);
      if (a) {
        log(`Articol șters: „${a.title}”`);
        if (a.imageId && !state.articles.some((x) => x.imageId === a.imageId)) await Images.remove(a.imageId);
      }
      save();
    },
    getActivity: () => [...state.activity],
    // Export / import (include imaginile)
    async exportData() {
      const images = {};
      for (const a of state.articles) {
        if (a.imageId && !images[a.imageId]) {
          const b = await Images.blob(a.imageId);
          if (b) images[a.imageId] = await blobToDataURL(b);
        }
      }
      if (state.brand && state.brand.logoId && !images[state.brand.logoId]) {
        const b = await Images.blob(state.brand.logoId);
        if (b) images[state.brand.logoId] = await blobToDataURL(b);
      }
      return JSON.stringify({ ...state, ai: { ...state.ai, apiKey: "" }, pinHash: "", images }, null, 2);
    },
    async importData(json) {
      const data = JSON.parse(json);
      if (!Array.isArray(data.articles)) throw new Error("Fișier invalid");
      const images = data.images || {};
      for (const [id, dataUrl] of Object.entries(images)) {
        const blob = await (await fetch(dataUrl)).blob();
        await Images.putBlob(id, blob);
      }
      delete data.images;
      const keepKey = state.ai.apiKey;
      const keepPin = state.pinHash;
      state = { ...defaults(), ...data };
      if (!state.ai.apiKey) state.ai.apiKey = keepKey;
      state.pinHash = keepPin;
      log("Date importate");
      save();
    },
    async reset() {
      for (const a of state.articles) if (a.imageId) await Images.remove(a.imageId);
      const keep = { company: state.company, services: state.services, ai: state.ai, brand: state.brand, meta: state.meta, pinHash: state.pinHash, channels: state.channels };
      state = { ...defaults(), ...keep };
      save();
    },
  };
})();
