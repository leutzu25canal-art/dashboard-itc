/**
 * Publicare pe Facebook (pagină) și Instagram (cont Business legat de pagină),
 * direct din browser, prin Meta Graph API. Fără server și fără cost.
 *
 * Nu se salvează niciun token: la fiecare publicare se cere unul proaspăt
 * de la Facebook (utilizatorul trebuie să fie logat pe Facebook în browser).
 */
const Meta = (() => {
  const VERSION = "v25.0";
  const GRAPH = `https://graph.facebook.com/${VERSION}`;
  const SCOPES = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
    "instagram_basic",
    "instagram_content_publish",
    "business_management",
  ].join(",");

  let sdk = null;
  let auth = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function loadSdk(appId) {
    if (!appId) return Promise.reject(new Error("Lipsește App ID-ul Meta. Completează-l în Setări → Facebook și Instagram."));
    if (sdk) return sdk;
    sdk = new Promise((resolve, reject) => {
      window.fbAsyncInit = () => {
        FB.init({ appId, version: VERSION, cookie: true, xfbml: false });
        resolve(window.FB);
      };
      const s = document.createElement("script");
      s.src = "https://connect.facebook.net/ro_RO/sdk.js";
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onerror = () => {
        sdk = null;
        reject(new Error("Nu s-a putut încărca Facebook. Verifică internetul sau dezactivează blocarea reclamelor pentru acest site."));
      };
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("Facebook nu răspunde. Reîncearcă.")), 15000);
    });
    return sdk;
  }

  async function status(appId) {
    const FB = await loadSdk(appId);
    return new Promise((resolve) =>
      FB.getLoginStatus((r) => {
        auth = r.status === "connected" ? r.authResponse : null;
        resolve(r.status);
      }, true)
    );
  }

  async function login(appId) {
    const FB = await loadSdk(appId);
    return new Promise((resolve, reject) =>
      FB.login(
        (r) => {
          if (r.authResponse) {
            auth = r.authResponse;
            resolve(auth);
          } else reject(new Error("Conectarea la Facebook a fost anulată."));
        },
        { scope: SCOPES, return_scopes: true }
      )
    );
  }

  async function api(path, params = {}, method = "GET", token) {
    const url = new URL(GRAPH + path);
    const opts = { method };
    if (method === "GET") {
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      url.searchParams.set("access_token", token);
    } else {
      const fd = params instanceof FormData ? params : new FormData();
      if (!(params instanceof FormData)) Object.entries(params).forEach(([k, v]) => fd.append(k, v));
      fd.append("access_token", token);
      opts.body = fd;
    }
    const res = await fetch(url, opts);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      const e = json.error || {};
      throw new Error(translate(e) || `Eroare Facebook (${res.status})`);
    }
    return json;
  }

  // Mesaje de eroare mai ușor de înțeles
  function translate(e) {
    if (!e || !e.message) return "";
    if (e.code === 190) return "Sesiunea Facebook a expirat. Reconectează din Setări.";
    if (e.code === 10 || e.code === 200 || /permission/i.test(e.message))
      return "Lipsește o permisiune. Reconectează din Setări și bifează toate paginile și permisiunile cerute. (" + e.message + ")";
    if (e.code === 4 || e.code === 32 || e.code === 613) return "Prea multe cereri către Facebook. Încearcă din nou peste câteva minute.";
    if (e.code === 9004 || /media/i.test(e.message)) return "Instagram nu a acceptat imaginea. (" + e.message + ")";
    return e.message;
  }

  async function ensure(appId) {
    const s = await status(appId); // token proaspăt de fiecare dată
    if (s !== "connected") throw new Error("Nu ești conectat la Facebook. Mergi în Setări → Facebook și Instagram → Conectează.");
    return auth;
  }

  async function pages(appId) {
    const a = await ensure(appId);
    const r = await api("/me/accounts", { fields: "id,name,access_token,instagram_business_account{id,username}", limit: 100 }, "GET", a.accessToken);
    return r.data || [];
  }

  async function page(appId, pageId) {
    const list = await pages(appId);
    const p = list.find((x) => x.id === pageId);
    if (!p) throw new Error("Pagina aleasă nu mai e accesibilă. Reconectează din Setări.");
    return p;
  }

  async function uploadPhoto(pageId, blob, token, extra = {}) {
    const fd = new FormData();
    fd.append("source", blob, "postare.jpg");
    Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
    return api(`/${pageId}/photos`, fd, "POST", token);
  }

  /**
   * Publică postarea.
   * { appId, pageId, toFacebook, toInstagram, caption, fbBlob, igBlob, onStep }
   * Întoarce { facebook?: {ok,url|error}, instagram?: {ok,url|error} }
   */
  async function publish(o) {
    const step = o.onStep || (() => {});
    step("Se verifică conexiunea cu Facebook…");
    const p = await page(o.appId, o.pageId);
    const token = p.access_token;
    const out = {};
    let fbPhotoId = null;

    if (o.toFacebook) {
      step("Facebook: se publică…");
      try {
        if (o.fbBlob) {
          const r = await uploadPhoto(o.pageId, o.fbBlob, token, { message: o.caption, published: "true" });
          fbPhotoId = r.id;
          out.facebook = { ok: true, id: r.post_id || r.id, url: `https://www.facebook.com/${r.post_id || r.id}` };
        } else {
          const r = await api(`/${o.pageId}/feed`, { message: o.caption }, "POST", token);
          out.facebook = { ok: true, id: r.id, url: `https://www.facebook.com/${r.id}` };
        }
      } catch (e) {
        out.facebook = { ok: false, error: e.message };
      }
    }

    if (o.toInstagram) {
      try {
        const ig = p.instagram_business_account;
        if (!ig || !ig.id) throw new Error("Pagina nu are un cont Instagram Business/Creator conectat. Leagă-l din setările paginii de Facebook.");
        if (!o.igBlob) throw new Error("Instagram cere o imagine.");
        step("Instagram: se pregătește imaginea…");
        // Instagram ia imaginea de la o adresă publică: o urcăm ca foto (nepublicată) pe pagină
        let photoId = o.igBlob === o.fbBlob ? fbPhotoId : null;
        if (!photoId) photoId = (await uploadPhoto(o.pageId, o.igBlob, token, { published: "false", temporary: "true" })).id;
        const ph = await api(`/${photoId}`, { fields: "images" }, "GET", token);
        const best = (ph.images || []).sort((a, b) => b.width - a.width)[0];
        if (!best) throw new Error("Nu am putut obține adresa imaginii.");

        step("Instagram: se publică…");
        const c = await api(`/${ig.id}/media`, { image_url: best.source, caption: o.caption }, "POST", token);
        for (let i = 0; i < 20; i++) {
          const s = await api(`/${c.id}`, { fields: "status_code" }, "GET", token);
          if (s.status_code === "FINISHED") break;
          if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error("Instagram nu a putut procesa imaginea.");
          await sleep(1500);
        }
        const m = await api(`/${ig.id}/media_publish`, { creation_id: c.id }, "POST", token);
        let url = `https://www.instagram.com/${ig.username || ""}`;
        try {
          url = (await api(`/${m.id}`, { fields: "permalink" }, "GET", token)).permalink || url;
        } catch {}
        out.instagram = { ok: true, id: m.id, url };
      } catch (e) {
        out.instagram = { ok: false, error: e.message };
      }
    }
    return out;
  }

  function logout() {
    auth = null;
    try {
      if (window.FB) FB.logout(() => {});
    } catch {}
  }

  /**
   * Statistici pentru postările publicate.
   * fbIds / igIds: liste de ID-uri. Întoarce { [id]: { likes, comments, shares } }.
   */
  async function stats(appId, pageId, fbIds = [], igIds = []) {
    const p = await page(appId, pageId);
    const token = p.access_token;
    const out = {};
    const chunk = (arr) => arr.reduce((a, x, i) => (i % 40 ? a[a.length - 1].push(x) : a.push([x]), a), []);
    for (const ids of chunk(fbIds)) {
      const r = await api("/", { ids: ids.join(","), fields: "reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares" }, "GET", token);
      ids.forEach((id) => {
        const v = r[id];
        if (!v) return;
        out[id] = {
          likes: (v.reactions && v.reactions.summary && v.reactions.summary.total_count) || 0,
          comments: (v.comments && v.comments.summary && v.comments.summary.total_count) || 0,
          shares: (v.shares && v.shares.count) || 0,
        };
      });
    }
    for (const ids of chunk(igIds)) {
      const r = await api("/", { ids: ids.join(","), fields: "like_count,comments_count" }, "GET", token);
      ids.forEach((id) => r[id] && (out[id] = { likes: r[id].like_count || 0, comments: r[id].comments_count || 0, shares: 0 }));
    }
    return out;
  }

  return { status, login, pages, publish, logout, loadSdk, stats };
})();
