/* Dashboard ITC — logica interfeței */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const STATUS_LABEL = { draft: "Ciornă", scheduled: "Programat", published: "Publicat", rejected: "Respins" };
  const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
  const DOW = ["Lun", "Mar", "Mie", "Joi", "Vin", "Sâm", "Dum"];
  const DOW_JS = [1, 2, 3, 4, 5, 6, 0]; // Lun..Dum -> getDay()
  const TONES = ["profesional", "prietenos", "educativ"];
  const BASE_TITLE = document.title;

  let calCursor = new Date();
  calCursor.setDate(1);

  // ---------- Utilitare ----------
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function fmtDate(iso, withTime = true) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return "—";
    const opts = { day: "2-digit", month: "short", year: "numeric" };
    if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleString("ro-RO", opts);
  }
  const pad = (n) => String(n).padStart(2, "0");
  function toLocalInput(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function toast(msg, ms = 2600) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), ms);
  }

  const badge = (s) => `<span class="badge badge-${s}">${STATUS_LABEL[s] || s}</span>`;

  function endOfToday() {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d;
  }
  // O postare „de aprobat”: programată pentru azi sau o zi trecută, încă fără răspuns.
  const isPending = (a) => a.status === "scheduled" && a.publishAt && new Date(a.publishAt) <= endOfToday();

  const fullText = (a) => [a.text, a.hashtags].filter((x) => x && x.trim()).join("\n\n");

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Text copiat");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      toast("Text copiat");
    }
  }

  function defaultEngine() {
    return Store.getSettings().ai.apiKey ? "claude" : "local";
  }

  const busy = new Set(); // postări în curs de publicare

  // ---------- Contor caractere (limite Instagram) ----------
  function updateCount(textSel, tagsSel, outSel) {
    const t = $(textSel).value, h = $(tagsSel).value;
    const len = fullText({ text: t, hashtags: h }).length;
    const tags = (h.match(/#[\p{L}\p{N}_]+/gu) || []).length + (t.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    const over = len > 2200 || tags > 30;
    $(outSel).className = "counter" + (over ? " over" : "");
    $(outSel).textContent = `${len} / 2200 caractere · ${tags} hashtag-uri (max. 30 pe Instagram)${over ? " · prea lung pentru Instagram" : ""}`;
  }

  // ---------- Imagine de brand ----------
  async function brandCanvas({ headline, service, style, format, photoId }) {
    const s = Store.getSettings();
    return Brand.render({
      headline,
      service,
      style: style || s.brand.style,
      format: format || s.brand.format,
      company: s.company,
      brand: s.brand,
      photoUrl: await Store.Images.url(photoId),
      logoUrl: (await Store.Images.url(s.brand.logoId)) || "logo-itc.png",
    });
  }
  async function autoBrandImage(a) {
    const c = await brandCanvas({ headline: Brand.headlineFrom(a), service: a.service });
    return Store.Images.saveBlob(await Brand.toBlob(c));
  }

  let brandCtx = null;
  let brandTimer = null;
  function openBrand(ctx) {
    brandCtx = ctx;
    const s = Store.getSettings();
    $("#b-headline").value = ctx.headline || "";
    $("#b-service").value = ctx.service || "";
    $("#b-style").value = ctx.photoId ? "foto" : s.brand.style;
    $("#b-format").value = s.brand.format;
    $("#b-use").hidden = !ctx.onUse;
    $("#brandm").hidden = false;
    renderBrandPreview();
  }
  async function renderBrandPreview() {
    if (!brandCtx) return;
    const style = $("#b-style").value;
    $("#b-hint").textContent = style === "foto" && !brandCtx.photoId ? "Pentru stilul „Poza mea” încarcă întâi o poză; până atunci se folosește stilul colorat." : "";
    const c = await brandCanvas({ headline: $("#b-headline").value, service: $("#b-service").value, style, format: $("#b-format").value, photoId: brandCtx.photoId });
    $("#b-preview").innerHTML = "";
    $("#b-preview").appendChild(c);
  }
  ["#b-headline", "#b-service", "#b-style", "#b-format"].forEach((sel) =>
    $(sel).addEventListener("input", () => {
      clearTimeout(brandTimer);
      brandTimer = setTimeout(renderBrandPreview, 150);
    })
  );
  $("#b-use").addEventListener("click", async () => {
    const c = $("#b-preview canvas");
    if (!c || !brandCtx || !brandCtx.onUse) return;
    const id = await Store.Images.saveBlob(await Brand.toBlob(c));
    $("#brandm").hidden = true;
    brandCtx.onUse(id);
    toast("Imagine de brand adăugată");
  });

  // ---------- Previzualizare postare ----------
  async function renderPreview(el, { text, hashtags, imageId }) {
    const s = Store.getSettings();
    const url = await Store.Images.url(imageId);
    const body = esc(text || "").replace(/\n/g, "<br>");
    const tags = esc(hashtags || "");
    el.innerHTML = `
      <div class="pp-head">
        <span class="pp-avatar"><img src="logo-mark.png" alt="" /></span>
        <div><div class="pp-name">${esc(s.company.name)}</div><div class="pp-meta">Acum · 🌐</div></div>
      </div>
      <div class="pp-text">${body || '<span class="muted">Textul postării apare aici.</span>'}${tags ? `<div class="pp-tags">${tags}</div>` : ""}</div>
      ${url ? `<img class="pp-img" src="${url}" alt="" />` : `<div class="pp-noimg">Fără imagine</div>`}
    `;
  }

  // ---------- Zonă de încărcare imagine ----------
  function setupDropzone({ zone, input, img, hint, removeBtn, onChange }) {
    let current = null;
    async function show(id) {
      current = id;
      const url = await Store.Images.url(id);
      img.src = url || "";
      img.hidden = !url;
      hint.hidden = !!url;
      removeBtn.hidden = !url;
    }
    async function handle(file) {
      if (!file || !file.type.startsWith("image/")) return toast("Alege un fișier imagine (JPG, PNG).");
      try {
        const id = await Store.Images.save(file);
        await show(id);
        onChange(id);
        toast("Imagine încărcată");
      } catch (e) {
        toast(e.message);
      }
    }
    zone.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      handle(input.files[0]);
      input.value = "";
    });
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("drag");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("drag");
      handle(e.dataTransfer.files[0]);
    });
    removeBtn.addEventListener("click", () => {
      show(null);
      onChange(null);
    });
    return { show, get: () => current };
  }

  // ---------- Navigare ----------
  function showView(name) {
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    render();
    window.scrollTo(0, 0);
  }
  $$(".nav-item").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

  // ---------- Randare generală ----------
  function render() {
    renderOverview();
    renderArticles();
    renderCalendar();
    renderSettings();
    fillServiceSelects();
  }

  function fillServiceSelects() {
    const services = Store.getSettings().services;
    ["#g-service", "#f-service"].forEach((sel) => {
      const el = $(sel);
      const val = el.value;
      el.innerHTML = services.map((s) => `<option>${esc(s)}</option>`).join("");
      if (services.includes(val)) el.value = val;
    });
  }

  function channelChips(container, selected) {
    container.innerHTML = Store.getChannels()
      .map((c) => `<label class="chip"><input type="checkbox" value="${esc(c)}" ${selected.includes(c) ? "checked" : ""}/>${esc(c)}</label>`)
      .join("");
  }
  const checkedValues = (container) => [...container.querySelectorAll("input:checked")].map((i) => i.value);

  function pubTarget(a) {
    const s = Store.getSettings();
    const meta = (a.channels || []).filter(isMetaChannel);
    if (!meta.length) return "Publicare manuală";
    return s.meta.appId && s.meta.pageId ? `Se publică automat pe ${meta.join(" și ")}` : `${meta.join(" și ")}: manual (Facebook neconectat)`;
  }

  // ---------- Prezentare generală + aprobare ----------
  async function renderOverview() {
    const arts = Store.getArticles();
    const pending = arts.filter(isPending).sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt));
    const count = (s) => arts.filter((a) => a.status === s).length;

    const hr = new Date().getHours();
    $("#greeting").textContent = hr < 11 ? "Bună dimineața" : hr < 18 ? "Bună ziua" : "Bună seara";
    const today = new Date().toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long" });
    $("#today-label").textContent = today.charAt(0).toUpperCase() + today.slice(1) + (pending.length ? ` · ${pending.length === 1 ? "o postare așteaptă" : pending.length + " postări așteaptă"} răspunsul tău` : "");
    $("#stat-pending").textContent = pending.length;
    $("#stat-scheduled").textContent = arts.filter((a) => a.status === "scheduled" && !isPending(a)).length;
    $("#stat-published").textContent = count("published");
    $("#stat-draft").textContent = count("draft");

    const nav = $("#nav-pending");
    nav.hidden = !pending.length;
    nav.textContent = pending.length;
    document.title = pending.length ? `(${pending.length}) ${BASE_TITLE}` : BASE_TITLE;

    const list = $("#approval-list");
    if (!pending.length) {
      const next = arts.filter((a) => a.status === "scheduled").sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt))[0];
      list.innerHTML = `<div class="decision-empty"><span class="dot"></span><span><strong>Totul e la zi.</strong> ${next ? "Următoarea postare: " + esc(next.service || next.title) + ", " + fmtDate(next.publishAt) + "." : "Nu ai postări programate. Folosește Generatorul ca să planifici câteva săptămâni."}</span></div>`;
    } else {
      const cards = await Promise.all(
        pending.map(async (a) => {
          const url = await Store.Images.url(a.imageId);
          const overdue = new Date(a.publishAt) < new Date(new Date().setHours(0, 0, 0, 0));
          return `
          <div class="approval-card">
            <div class="ac-img">${url ? `<img src="${url}" alt="" />` : `<button class="ac-noimg" data-edit="${a.id}">+ Adaugă imagine</button>`}</div>
            <div class="ac-body">
              <div class="ac-meta">${fmtDate(a.publishAt)} ${overdue ? '<span class="badge badge-rejected">Întârziată</span>' : ""} · ${esc((a.channels || []).join(", ") || "fără canale")}</div>
              <div class="ac-title">${esc(a.title)}</div>
              <div class="ac-text">${esc(a.text || "").slice(0, 260)}${(a.text || "").length > 260 ? "…" : ""}</div>
              <div class="ac-meta">${pubTarget(a)}${a.imageId ? "" : " · fără imagine: se creează automat imaginea de brand"}</div>
              ${a.lastError ? `<div class="ac-err">Ultima încercare a eșuat: ${esc(a.lastError)}</div>` : ""}
              <div class="ac-actions">
                <button class="btn btn-yes" data-yes="${a.id}">${busy.has(a.id) ? "Se publică…" : "✓ Da, publică"}</button>
                <button class="btn btn-no" data-no="${a.id}">✕ Nu</button>
                <button class="btn btn-sm" data-regen="${a.id}">↻ Alt text</button>
                <button class="btn btn-sm" data-edit="${a.id}">Editează</button>
              </div>
            </div>
          </div>`;
        })
      );
      list.innerHTML = cards.join("");
    }

    const upcoming = arts
      .filter((a) => a.status === "scheduled" && !isPending(a))
      .sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt))
      .slice(0, 6);
    $("#upcoming-list").innerHTML = upcoming.length
      ? upcoming
          .map(
            (a) =>
              `<li><a href="#" data-edit="${a.id}">${esc(a.title)}</a><span class="muted nowrap">${a.imageId ? "" : '<span class="warn" title="Fără imagine">●</span> '}${fmtDate(a.publishAt)}</span></li>`
          )
          .join("")
      : `<li class="empty-row">Nicio postare programată. Folosește Generator → Planificare automată.</li>`;

    const act = Store.getActivity().slice(0, 8);
    $("#activity-list").innerHTML = act.length
      ? act.map((x) => `<li><span>${esc(x.text)}</span><span class="muted nowrap">${fmtDate(x.at)}</span></li>`).join("")
      : `<li class="empty-row">Nicio activitate încă.</li>`;
  }

  const isMetaChannel = (c) => /^(facebook|instagram)$/i.test(c);

  async function approve(id) {
    if (busy.has(id)) return;
    let a = Store.getArticle(id);
    if (!a) return;
    busy.add(id);
    const s = Store.getSettings();
    const st = $("#ready-status");
    const line = (cls, html) => `<div class="ps-line ${cls}">${html}</div>`;
    readyId = id;
    $("#ready-title").textContent = "Publicare: " + a.title.slice(0, 50);
    $("#ready").hidden = false;
    st.innerHTML = line("", '<span class="spinner"></span>Se pregătește postarea…');
    try {
      // fără imagine -> imagine de brand automată
      if (!a.imageId) {
        try {
          const imageId = await autoBrandImage(a);
          a = Store.saveArticle({ ...a, imageId }, `Imagine de brand creată: „${a.title}”`);
        } catch (e) {
          console.warn(e);
        }
      }
      await renderPreview($("#ready-preview"), a);
      $("#ready-download").hidden = !a.imageId;

      const ch = (a.channels || []).map((c) => c.toLowerCase());
      const toFacebook = ch.includes("facebook");
      const toInstagram = ch.includes("instagram");
      const connected = !!(s.meta.appId && s.meta.pageId);
      const others = (a.channels || []).filter((c) => !isMetaChannel(c));

      if (connected && (toFacebook || toInstagram)) {
        const blob = a.imageId ? await Store.Images.blob(a.imageId) : null;
        const igBlob = blob && toInstagram ? await Brand.fitInstagram(blob) : null;
        const res = await Meta.publish({
          appId: s.meta.appId,
          pageId: s.meta.pageId,
          toFacebook,
          toInstagram,
          caption: fullText(a),
          fbBlob: blob,
          igBlob: igBlob === blob ? blob : igBlob,
          onStep: (msg) => (st.innerHTML = line("", `<span class="spinner"></span>${esc(msg)}`)),
        });
        const names = { facebook: "Facebook", instagram: "Instagram" };
        const ok = Object.values(res).some((r) => r.ok);
        const all = Object.values(res).every((r) => r.ok);
        st.innerHTML =
          Object.entries(res)
            .map(([k, r]) =>
              r.ok
                ? line("ok", `✓ ${names[k]}: publicat. <a href="${esc(r.url)}" target="_blank" rel="noopener">Vezi postarea ↗</a>`)
                : line("err", `✕ ${names[k]}: ${esc(r.error)}`)
            )
            .join("") +
          (others.length ? line("", `Pentru ${esc(others.join(", "))} publică manual cu butoanele de mai jos.`) : "") +
          (!all ? line("muted", "Ce nu s-a publicat poți posta manual cu butoanele de mai jos.") : "");
        if (ok) {
          Store.saveArticle({ ...Store.getArticle(id), status: "published", publishedAt: new Date().toISOString(), links: res }, `Publicat: „${a.title}”`);
        } else {
          Store.saveArticle({ ...Store.getArticle(id), lastError: Object.values(res).map((r) => r.error).join(" | ") }, `Publicare eșuată: „${a.title}”`);
        }
      } else {
        Store.saveArticle({ ...a, status: "published", publishedAt: new Date().toISOString() }, `Aprobat: „${a.title}”`);
        st.innerHTML = connected
          ? line("ok", "✓ Aprobat. Postarea nu are bifat Facebook sau Instagram, așa că publică manual: copiază textul și descarcă imaginea.")
          : line("ok", "✓ Aprobat.") +
            line("", 'Facebook și Instagram nu sunt conectate încă (Setări → Facebook și Instagram), așa că publică manual: copiază textul și descarcă imaginea.');
      }
    } catch (e) {
      st.innerHTML =
        line("err", "✕ " + esc(e.message)) + line("muted", "Postarea nu a fost publicată și rămâne la aprobare. Poți încerca din nou sau o poți posta manual.");
    } finally {
      busy.delete(id);
      render();
    }
  }
  function reject(id) {
    const a = Store.getArticle(id);
    if (!a) return;
    Store.saveArticle({ ...a, status: "rejected" }, `Respins: „${a.title}”`);
    render();
    toast("Postare respinsă");
  }
  async function regenerate(id) {
    const a = Store.getArticle(id);
    if (!a) return;
    toast("Se generează textul…", 8000);
    try {
      const out = await Generator.generate(
        {
          service: a.service || Store.getSettings().services[0],
          platform: "ambele",
          tone: a.tone || "profesional",
          length: a.length || "mediu",
          engine: defaultEngine(),
          seasonal: true,
          date: a.publishAt,
        },
        Store.getSettings(),
        Store.getUsedHooks()
      );
      Store.addUsedHook(out.hook);
      // imaginea de brand veche avea titlul vechi -> o refacem la aprobare
      const patch = { title: out.title, text: out.text, hashtags: out.hashtags };
      Store.saveArticle({ ...a, ...patch }, `Text regenerat: „${out.title}”`);
      render();
      toast("Text nou generat");
    } catch (e) {
      toast(e.message, 5000);
    }
  }

  // ---------- Fereastra de publicare ----------
  let readyId = null;
  $("#ready-copy").addEventListener("click", () => copy(fullText(Store.getArticle(readyId))));
  $("#ready-download").addEventListener("click", async () => {
    const a = Store.getArticle(readyId);
    const blob = await Store.Images.blob(a.imageId);
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `postare-${toDateInput(new Date(a.publishAt || Date.now()))}.jpg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  // ---------- Generator ----------
  let genOpts = null;
  let genHook = null;
  const genImage = setupDropzone({
    zone: $("#r-drop"),
    input: $("#r-file"),
    img: $("#r-img"),
    hint: $("#r-drop-hint"),
    removeBtn: $("#r-img-remove"),
    onChange: () => updateGenPreview(),
  });
  function updateGenPreview() {
    updateCount("#r-text", "#r-hashtags", "#r-count");
    renderPreview($("#gen-preview"), { text: $("#r-text").value, hashtags: $("#r-hashtags").value, imageId: genImage.get() });
  }
  ["#r-text", "#r-hashtags"].forEach((s) => $(s).addEventListener("input", updateGenPreview));

  $("#g-engine").addEventListener("change", () => ($("#g-extra-wrap").hidden = $("#g-engine").value !== "claude"));

  function defaultDate() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return toLocalInput(d.toISOString());
  }

  async function runGenerate() {
    genOpts = {
      service: $("#g-service").value,
      platform: $("#g-platform").value,
      tone: $("#g-tone").value,
      length: $("#g-length").value,
      engine: $("#g-engine").value,
      extra: $("#g-extra").value.trim(),
      seasonal: $("#g-seasonal").checked,
      date: $("#r-date").value ? new Date($("#r-date").value).toISOString() : undefined,
    };
    const btns = [$("#g-submit"), $("#r-regen")];
    btns.forEach((b) => (b.disabled = true));
    $("#g-submit").textContent = "Se generează…";
    try {
      const out = await Generator.generate(genOpts, Store.getSettings(), Store.getUsedHooks());
      genHook = out.hook;
      $("#r-title").value = out.title;
      $("#r-text").value = out.text;
      $("#r-hashtags").value = out.hashtags;
      if (!$("#r-date").value) $("#r-date").value = defaultDate();
      if (!$("#r-channels").children.length) {
        const pl = genOpts.platform;
        const sel = Store.getChannels().filter((c) => pl === "ambele" || c.toLowerCase() === pl);
        channelChips($("#r-channels"), sel.length ? sel : Store.getChannels());
      }
      $("#gen-result").hidden = false;
      updateGenPreview();
    } catch (e) {
      toast(e.message, 6000);
    } finally {
      btns.forEach((b) => (b.disabled = false));
      $("#g-submit").textContent = "Generează text";
    }
  }
  $("#gen-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runGenerate();
  });
  $("#r-regen").addEventListener("click", runGenerate);
  $("#r-copy").addEventListener("click", () => copy(fullText({ text: $("#r-text").value, hashtags: $("#r-hashtags").value })));

  function saveGenerated(status) {
    const date = $("#r-date").value;
    if (status === "scheduled" && !date) return toast("Alege data și ora publicării.");
    if (!$("#r-text").value.trim()) return toast("Textul este gol.");
    Store.saveArticle({
      title: $("#r-title").value.trim() || genOpts.service,
      text: $("#r-text").value,
      hashtags: $("#r-hashtags").value.trim(),
      service: genOpts.service,
      tone: genOpts.tone,
      length: genOpts.length,
      imageId: genImage.get(),
      channels: checkedValues($("#r-channels")),
      status,
      publishAt: date ? new Date(date).toISOString() : "",
    });
    Store.addUsedHook(genHook);
    // pregătește generatorul pentru următoarea postare
    $("#gen-result").hidden = true;
    $("#r-date").value = "";
    $("#r-channels").innerHTML = "";
    genImage.show(null);
    $("#gen-preview").innerHTML = "";
    render();
    toast(status === "scheduled" ? "Postare programată" : "Ciornă salvată");
  }
  $("#r-draft").addEventListener("click", () => saveGenerated("draft"));
  $("#r-schedule").addEventListener("click", () => saveGenerated("scheduled"));

  // ---------- Planificare automată ----------
  $("#plan-days").innerHTML = DOW.map(
    (d, i) => `<label class="chip"><input type="checkbox" value="${DOW_JS[i]}" ${[0, 2, 4].includes(i) ? "checked" : ""}/>${d}</label>`
  ).join("");
  $("#plan-start").value = toDateInput(new Date(Date.now() + 86400000));

  function planDates() {
    const days = checkedValues($("#plan-days")).map(Number);
    const [h, m] = ($("#plan-time").value || "10:00").split(":").map(Number);
    const weeks = Math.max(1, Math.min(12, Number($("#plan-weeks").value) || 1));
    const start = new Date($("#plan-start").value + "T00:00");
    if (isNaN(start) || !days.length) return [];
    const out = [];
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (days.includes(d.getDay())) {
        d.setHours(h, m, 0, 0);
        out.push(d);
      }
    }
    return out;
  }
  function updatePlanSummary() {
    const n = planDates().length;
    $("#plan-summary").textContent = n ? `Se vor crea ${n} postări programate.` : "Alege cel puțin o zi.";
  }
  ["#plan-days", "#plan-time", "#plan-weeks", "#plan-start"].forEach((s) => $(s).addEventListener("change", updatePlanSummary));
  $("#plan-weeks").addEventListener("input", updatePlanSummary);
  updatePlanSummary();

  $("#plan-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const dates = planDates();
    if (!dates.length) return toast("Alege cel puțin o zi.");
    const settings = Store.getSettings();
    if (!settings.services.length) return toast("Adaugă servicii în Setări.");
    const engine = $("#plan-engine").value;
    const toneSel = $("#plan-tone").value;
    const length = $("#plan-length").value;
    const seasonal = $("#plan-seasonal").checked;

    // continuă rotația de unde a rămas ultima postare programată
    const last = Store.getArticles().filter((a) => a.service).sort((a, b) => new Date(b.publishAt || 0) - new Date(a.publishAt || 0))[0];
    let idx = last ? (settings.services.indexOf(last.service) + 1) % settings.services.length : 0;

    const btn = $("#plan-submit");
    btn.disabled = true;
    let made = 0;
    try {
      for (const d of dates) {
        btn.textContent = `Se generează ${made + 1} din ${dates.length}…`;
        const service = settings.services[idx % settings.services.length];
        const tone = toneSel === "mix" ? TONES[made % TONES.length] : toneSel;
        const out = await Generator.generate({ service, platform: "ambele", tone, length, engine, seasonal, date: d.toISOString() }, settings, Store.getUsedHooks());
        Store.addUsedHook(out.hook);
        Store.saveArticle(
          { ...out, service, tone, length, imageId: null, channels: [...settings.channels], status: "scheduled", publishAt: d.toISOString() },
          `Programat automat: „${out.title}”`
        );
        idx++;
        made++;
      }
      toast(`${made} postări programate. Poți adăuga poze din Postări; altfel se creează automat imaginea de brand.`, 5000);
    } catch (err) {
      toast(`${made} create, apoi eroare: ${err.message}`, 6000);
    } finally {
      btn.disabled = false;
      btn.textContent = "Generează și programează";
      render();
    }
  });

  // ---------- Statistici ----------
  // ID-ul postării: salvat la publicare sau extras din link (postări mai vechi)
  function postIds(a) {
    const L = a.links || {};
    const fb = L.facebook && L.facebook.ok ? L.facebook.id || (L.facebook.url || "").split("/").pop() : null;
    const ig = L.instagram && L.instagram.ok ? L.instagram.id || null : null;
    return { fb, ig };
  }
  function statsCell(a) {
    if (a.status !== "published" || !a.stats) return '<span class="muted">—</span>';
    const t = Object.values(a.stats).reduce((s, x) => ({ likes: s.likes + x.likes, comments: s.comments + x.comments, shares: s.shares + x.shares }), { likes: 0, comments: 0, shares: 0 });
    return `<span class="st" title="Aprecieri, comentarii, distribuiri (Facebook + Instagram)">
      <span>👍 ${t.likes}</span><span>💬 ${t.comments}</span><span>↗ ${t.shares}</span></span>`;
  }
  async function refreshStats() {
    const s = Store.getSettings();
    if (!s.meta.appId || !s.meta.pageId) return toast("Conectează întâi Facebook în Setări.", 4000);
    const pub = Store.getArticles().filter((a) => a.status === "published" && a.links);
    const fbIds = [], igIds = [];
    pub.forEach((a) => {
      const { fb, ig } = postIds(a);
      if (fb) fbIds.push(fb);
      if (ig) igIds.push(ig);
    });
    if (!fbIds.length && !igIds.length) return toast("Nu există încă postări publicate prin dashboard.");
    const btn = $("#btn-stats");
    btn.disabled = true;
    btn.textContent = "Se actualizează…";
    try {
      const res = await Meta.stats(s.meta.appId, s.meta.pageId, fbIds, igIds);
      let n = 0;
      pub.forEach((a) => {
        const { fb, ig } = postIds(a);
        const st = {};
        if (fb && res[fb]) st.facebook = res[fb];
        if (ig && res[ig]) st.instagram = res[ig];
        if (Object.keys(st).length) {
          n++;
          Store.saveArticle({ ...a, stats: st, statsAt: new Date().toISOString() }, false);
        }
      });
      render();
      toast(n ? `Statistici actualizate pentru ${n} postări.` : "Facebook nu a returnat statistici (pe o pagină nepublicată nu sunt disponibile).", 5000);
    } catch (e) {
      toast(/does not exist|Unsupported get/.test(e.message) ? "Statisticile nu sunt disponibile pe o pagină nepublicată. Vor merge pe pagina reală." : e.message, 6000);
    } finally {
      btn.disabled = false;
      btn.textContent = "Actualizează statisticile";
    }
  }
  $("#btn-stats").addEventListener("click", refreshStats);

  // ---------- Postări ----------
  async function renderArticles() {
    const q = $("#search").value.trim().toLowerCase();
    const st = $("#filter-status").value;
    const im = $("#filter-image").value;
    const rows = Store.getArticles()
      .filter((a) => st === "all" || a.status === st)
      .filter((a) => im === "all" || !a.imageId)
      .filter((a) => !q || [a.title, a.text, a.hashtags].join(" ").toLowerCase().includes(q))
      .sort((a, b) => new Date(b.publishAt || b.updatedAt) - new Date(a.publishAt || a.updatedAt));

    const html = await Promise.all(
      rows.map(async (a) => {
        const url = await Store.Images.url(a.imageId);
        return `
      <tr>
        <td class="thumb-cell">${url ? `<img class="thumb" src="${url}" alt="" />` : `<button class="thumb thumb-empty" data-edit="${a.id}" title="Adaugă imagine">+</button>`}</td>
        <td class="title-cell">${esc(a.title)}<div class="muted small">${esc(a.service || "")}</div></td>
        <td>${badge(a.status)}${isPending(a) ? ' <span class="badge badge-pending">De aprobat</span>' : ""}</td>
        <td>${esc((a.channels || []).join(", ")) || "—"}</td>
        <td>${fmtDate(a.publishAt)}</td>
        <td>${statsCell(a)}</td>
        <td class="right">
          <span class="row-actions">
            ${isPending(a) ? `<button class="btn btn-sm btn-yes" data-yes="${a.id}">Da</button><button class="btn btn-sm btn-no" data-no="${a.id}">Nu</button>` : ""}
            ${!isPending(a) && a.status !== "published" ? `<button class="btn btn-sm" data-pub="${a.id}" title="Publică acum">Publică</button>` : ""}
            ${a.status === "published" && a.links ? Object.values(a.links).filter((l) => l.ok).map((l) => `<a class="btn btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener">↗</a>`).join("") : ""}
            <button class="btn btn-sm" data-edit="${a.id}">Editează</button>
            <button class="btn btn-sm" data-copy="${a.id}">Copiază</button>
            <button class="btn btn-sm" data-dup="${a.id}">Duplică</button>
            <button class="btn btn-sm btn-danger" data-del="${a.id}">Șterge</button>
          </span>
        </td>
      </tr>`;
      })
    );
    $("#articles-body").innerHTML = html.join("");
    $("#articles-empty").hidden = rows.length > 0;
  }
  $("#search").addEventListener("input", renderArticles);
  $("#filter-status").addEventListener("change", renderArticles);
  $("#filter-image").addEventListener("change", renderArticles);

  // ---------- Calendar ----------
  function renderCalendar() {
    const y = calCursor.getFullYear();
    const m = calCursor.getMonth();
    $("#cal-title").textContent = `${MONTHS[m]} ${y}`;
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(y, m, 1 - offset);
    const todayKey = new Date().toDateString();

    const byDay = {};
    Store.getArticles().forEach((a) => {
      if (!a.publishAt) return;
      const k = new Date(a.publishAt).toDateString();
      (byDay[k] = byDay[k] || []).push(a);
    });

    let html = DOW.map((d) => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const k = d.toDateString();
      const cls = ["cal-day", d.getMonth() !== m ? "other" : "", k === todayKey ? "today" : ""].join(" ");
      const items = (byDay[k] || [])
        .sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt))
        .map(
          (a) =>
            `<div class="cal-item ${a.status}" data-edit="${a.id}" ${a.status === "scheduled" || a.status === "draft" ? `draggable="true" data-drag="${a.id}"` : ""} title="${esc(a.title)}">${a.imageId ? "" : "○ "}${new Date(a.publishAt).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })} ${esc(a.service || a.title)}</div>`
        )
        .join("");
      html += `<div class="${cls}" data-date="${toDateInput(d)}"><span class="cal-num">${d.getDate()}</span>${items}</div>`;
    }
    $("#calendar").innerHTML = html;
  }
  // reprogramare prin tragere
  const cal = $("#calendar");
  cal.addEventListener("dragstart", (e) => {
    const it = e.target.closest("[data-drag]");
    if (it) e.dataTransfer.setData("text/plain", it.dataset.drag);
  });
  cal.addEventListener("dragover", (e) => {
    const day = e.target.closest(".cal-day");
    if (!day) return;
    e.preventDefault();
    $$(".cal-day.drop").forEach((x) => x !== day && x.classList.remove("drop"));
    day.classList.add("drop");
  });
  cal.addEventListener("dragleave", (e) => {
    const day = e.target.closest(".cal-day");
    if (day && !day.contains(e.relatedTarget)) day.classList.remove("drop");
  });
  cal.addEventListener("drop", (e) => {
    const day = e.target.closest(".cal-day");
    if (!day) return;
    e.preventDefault();
    day.classList.remove("drop");
    const a = Store.getArticle(e.dataTransfer.getData("text/plain"));
    if (!a) return;
    const old = new Date(a.publishAt || Date.now());
    const [y, m, dd] = day.dataset.date.split("-").map(Number);
    const nd = new Date(y, m - 1, dd, old.getHours(), old.getMinutes());
    Store.saveArticle({ ...a, publishAt: nd.toISOString() }, `Reprogramat: „${a.title}” pe ${fmtDate(nd.toISOString())}`);
    render();
    toast("Postare mutată pe " + fmtDate(nd.toISOString(), false));
  });

  $("#cal-prev").addEventListener("click", () => {
    calCursor.setMonth(calCursor.getMonth() - 1);
    renderCalendar();
  });
  $("#cal-next").addEventListener("click", () => {
    calCursor.setMonth(calCursor.getMonth() + 1);
    renderCalendar();
  });
  $("#cal-today").addEventListener("click", () => {
    calCursor = new Date();
    calCursor.setDate(1);
    renderCalendar();
  });

  // ---------- Editor ----------
  let edOriginalImage = null;
  let edSaved = false;
  const edImage = setupDropzone({
    zone: $("#f-drop"),
    input: $("#f-file"),
    img: $("#f-img"),
    hint: $("#f-drop-hint"),
    removeBtn: $("#f-img-remove"),
    onChange: () => updateEdPreview(),
  });
  function updateEdPreview() {
    updateCount("#f-text", "#f-hashtags", "#f-count");
    renderPreview($("#f-preview"), { text: $("#f-text").value, hashtags: $("#f-hashtags").value, imageId: edImage.get() });
  }
  ["#f-text", "#f-hashtags"].forEach((s) => $(s).addEventListener("input", updateEdPreview));

  function openEditor(article) {
    const a = article || {
      title: "",
      text: "",
      hashtags: "",
      service: Store.getSettings().services[0],
      imageId: null,
      channels: Store.getChannels(),
      status: "draft",
      publishAt: "",
    };
    fillServiceSelects();
    $("#editor-title").textContent = article ? "Editează postarea" : "Postare nouă";
    $("#f-id").value = a.id || "";
    $("#f-title").value = a.title || "";
    $("#f-service").value = a.service || Store.getSettings().services[0];
    $("#f-text").value = a.text || "";
    $("#f-hashtags").value = a.hashtags || "";
    $("#f-status").value = a.status;
    $("#f-date").value = toLocalInput(a.publishAt);
    channelChips($("#f-channels"), a.channels || []);
    edOriginalImage = a.imageId || null;
    edSaved = false;
    edImage.show(edOriginalImage);
    updateEdPreview();
    $("#editor").hidden = false;
    $("#f-title").focus();
  }

  async function closeEditor() {
    if ($("#editor").hidden) return;
    $("#editor").hidden = true;
    // imagine încărcată dar nesalvată -> o ștergem
    const cur = edImage.get();
    if (!edSaved && cur && cur !== edOriginalImage) await Store.Images.remove(cur);
  }

  $("#f-regen").addEventListener("click", async () => {
    const btn = $("#f-regen");
    btn.disabled = true;
    btn.textContent = "Se generează…";
    try {
      const out = await Generator.generate(
        { service: $("#f-service").value, platform: "ambele", tone: "profesional", length: "mediu", engine: defaultEngine(), seasonal: true, date: $("#f-date").value ? new Date($("#f-date").value).toISOString() : undefined },
        Store.getSettings(),
        Store.getUsedHooks()
      );
      Store.addUsedHook(out.hook);
      $("#f-title").value = out.title;
      $("#f-text").value = out.text;
      $("#f-hashtags").value = out.hashtags;
      updateEdPreview();
    } catch (e) {
      toast(e.message, 5000);
    } finally {
      btn.disabled = false;
      btn.textContent = "↻ Generează text pentru serviciu";
    }
  });

  $("#article-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $("#f-status").value;
    const dateVal = $("#f-date").value;
    if (status === "scheduled" && !dateVal) return toast("Alege data și ora pentru o postare programată.");
    const id = $("#f-id").value;
    const prev = id ? Store.getArticle(id) : {};
    const imageId = edImage.get();
    Store.saveArticle({
      ...prev,
      id: id || undefined,
      title: $("#f-title").value.trim(),
      service: $("#f-service").value,
      text: $("#f-text").value,
      hashtags: $("#f-hashtags").value.trim(),
      imageId,
      channels: checkedValues($("#f-channels")),
      status,
      publishAt: dateVal ? new Date(dateVal).toISOString() : status === "published" ? new Date().toISOString() : "",
    });
    edSaved = true;
    // imaginea veche înlocuită -> o ștergem dacă nu mai e folosită
    if (edOriginalImage && edOriginalImage !== imageId && !Store.getArticles().some((a) => a.imageId === edOriginalImage)) {
      await Store.Images.remove(edOriginalImage);
    }
    await closeEditor();
    render();
    toast("Postare salvată");
  });

  $("#btn-new").addEventListener("click", () => openEditor());

  // închidere modale
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-close]");
    if (c) c.dataset.close === "editor" ? closeEditor() : ($("#" + c.dataset.close).hidden = true);
  });
  ["editor", "ready", "brandm", "contactm"].forEach((id) =>
    $("#" + id).addEventListener("mousedown", (e) => {
      if (e.target.id === id) id === "editor" ? closeEditor() : ($("#" + id).hidden = true);
    })
  );
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#brandm").hidden) return ($("#brandm").hidden = true);
    if (!$("#contactm").hidden) return ($("#contactm").hidden = true);
    closeEditor();
    $("#ready").hidden = true;
  });

  // contexte pentru uneltele de imagine (generator / editor)
  const imgCtx = {
    gen: {
      zone: () => genImage,
      text: "#r-text",
      title: "#r-title",
      service: "#g-service",
      async set(id) {
        const old = genImage.get();
        await genImage.show(id);
        if (old && old !== id) Store.Images.remove(old);
        updateGenPreview();
      },
    },
    ed: {
      zone: () => edImage,
      text: "#f-text",
      title: "#f-title",
      service: "#f-service",
      async set(id) {
        const old = edImage.get();
        await edImage.show(id);
        if (old && old !== id && old !== edOriginalImage) Store.Images.remove(old);
        updateEdPreview();
      },
    },
  };

  // ---------- Acțiuni delegate ----------
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-edit],[data-del],[data-dup],[data-rmch],[data-yes],[data-no],[data-regen],[data-copy],[data-pub],[data-brand],[data-crop]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;
    if (d.edit) openEditor(Store.getArticle(d.edit));
    if (d.yes) approve(d.yes);
    if (d.pub && confirm("Publici această postare acum?")) approve(d.pub);
    if (d.brand) {
      const ctx = imgCtx[d.brand];
      openBrand({ headline: Brand.headlineFrom({ text: $(ctx.text).value, title: $(ctx.title).value }), service: $(ctx.service).value, photoId: ctx.zone().get(), onUse: (id) => ctx.set(id) });
    }
    if (d.crop) {
      const ctx = imgCtx[d.crop];
      const cur = ctx.zone().get();
      if (!cur) return toast("Încarcă întâi o imagine.");
      const blob = await Store.Images.blob(cur);
      const id = await Store.Images.saveBlob(await Brand.cropBlob(blob, Number(d.ratio)));
      ctx.set(id);
      toast("Imagine decupată");
    }
    if (d.no) reject(d.no);
    if (d.regen) regenerate(d.regen);
    if (d.copy) copy(fullText(Store.getArticle(d.copy)));
    if (d.del) {
      const a = Store.getArticle(d.del);
      if (a && confirm(`Ștergi postarea „${a.title}”?`)) {
        await Store.deleteArticle(a.id);
        render();
        toast("Postare ștearsă");
      }
    }
    if (d.dup) {
      const a = Store.getArticle(d.dup);
      Store.saveArticle({ ...a, id: undefined, title: a.title + " (copie)", status: "draft", publishAt: "" });
      render();
      toast("Postare duplicată");
    }
    if (d.rmch) {
      Store.removeChannel(d.rmch);
      render();
    }
  });

  // ---------- Setări ----------
  function renderSettings() {
    const s = Store.getSettings();
    $("#channels-list").innerHTML = s.channels.length
      ? s.channels.map((c) => `<li><span>${esc(c)}</span><button class="btn btn-sm btn-danger" data-rmch="${esc(c)}">Elimină</button></li>`).join("")
      : `<li class="empty-row">Niciun canal definit.</li>`;
    const ae = document.activeElement;
    if (ae && /INPUT|TEXTAREA/.test(ae.tagName) && ae.closest("#view-settings")) return; // nu suprascrie ce scrie utilizatorul
    $("#c-name").value = s.company.name;
    $("#c-website").value = s.company.website;
    $("#c-phone").value = s.company.phone;
    $("#c-email").value = s.company.email;
    $("#c-services").value = s.services.join("\n");
    $("#ai-key").value = s.ai.apiKey;
    $("#ai-model").value = s.ai.model;
    $("#br-primary").value = s.brand.primary;
    $("#br-accent").value = s.brand.accent;
    $("#br-style").value = s.brand.style;
    $("#br-format").value = s.brand.format;
    if (!$("#m-appid").matches(":focus")) $("#m-appid").value = s.meta.appId;
  }

  // ---------- Facebook și Instagram ----------
  let metaPages = [];
  function renderMeta() {
    const m = Store.getSettings().meta;
    $("#m-domain").textContent = location.hostname;
    $("#m-origin").textContent = location.origin;
    const on = !!(m.appId && m.pageId);
    $("#meta-badge").textContent = on ? "Conectat" : "Neconectat";
    $("#meta-badge").className = "badge " + (on ? "badge-published" : "badge-draft");
    $("#m-connect").textContent = on ? "Reconectează" : "Conectează Facebook";
    $("#m-disconnect").hidden = !on;
    $("#m-refresh").hidden = !m.appId;
    $("#m-info").innerHTML = on
      ? `<div>📘 Pagina: <strong>${esc(m.pageName)}</strong></div><div>${m.igId ? `📸 Instagram: <strong>@${esc(m.igUsername)}</strong>` : '<span class="warn-text">⚠ Pagina nu are un cont Instagram Business legat. Pe Instagram nu se va putea publica.</span>'}</div>`
      : "";
  }
  function fillPages(list) {
    metaPages = list;
    const m = Store.getSettings().meta;
    $("#m-page").innerHTML = list.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.instagram_business_account ? " (+ Instagram @" + esc(p.instagram_business_account.username || "") + ")" : ""}</option>`).join("");
    $("#m-page-wrap").hidden = list.length < 2;
    const sel = list.find((p) => p.id === m.pageId) || list[0];
    if (sel) {
      $("#m-page").value = sel.id;
      choosePage(sel.id);
    }
  }
  function choosePage(id) {
    const p = metaPages.find((x) => x.id === id);
    if (!p) return;
    const ig = p.instagram_business_account || {};
    Store.saveMeta({ pageId: p.id, pageName: p.name, igId: ig.id || "", igUsername: ig.username || "" });
    renderMeta();
    pubTargetsRefresh();
  }
  const pubTargetsRefresh = () => renderOverview();

  $("#m-appid").addEventListener("change", () => {
    const appId = $("#m-appid").value.trim();
    if (appId !== Store.getSettings().meta.appId) Store.saveMeta({ appId, pageId: "", pageName: "", igId: "", igUsername: "" });
    renderMeta();
  });
  $("#m-connect").addEventListener("click", async () => {
    const appId = $("#m-appid").value.trim();
    if (!/^\d{6,20}$/.test(appId)) return toast("Introdu App ID-ul aplicației Meta (doar cifre).", 4000);
    if (appId !== Store.getSettings().meta.appId) Store.saveMeta({ appId, pageId: "" });
    const btn = $("#m-connect");
    btn.disabled = true;
    try {
      await Meta.login(appId);
      const list = await Meta.pages(appId);
      if (!list.length) throw new Error("Nu am găsit nicio pagină. La conectare bifează pagina IT&C TECH.");
      fillPages(list);
      toast("Facebook conectat");
    } catch (e) {
      toast(e.message, 6000);
    } finally {
      btn.disabled = false;
      renderMeta();
    }
  });
  $("#m-refresh").addEventListener("click", async () => {
    try {
      fillPages(await Meta.pages(Store.getSettings().meta.appId));
      toast("Pagini actualizate");
    } catch (e) {
      toast(e.message, 6000);
    }
  });
  $("#m-page").addEventListener("change", () => choosePage($("#m-page").value));
  $("#m-disconnect").addEventListener("click", () => {
    Meta.logout();
    Store.saveMeta({ pageId: "", pageName: "", igId: "", igUsername: "" });
    $("#m-page-wrap").hidden = true;
    renderMeta();
    render();
    toast("Deconectat de la Facebook");
  });

  // ---------- Setări imagine de brand ----------
  async function renderLogo() {
    const url = await Store.Images.url(Store.getSettings().brand.logoId);
    $("#br-logo-img").src = url || "";
    $("#br-logo-img").hidden = !url;
    $("#br-logo-remove").hidden = !url;
  }
  $("#brand-form").addEventListener("submit", (e) => {
    e.preventDefault();
    Store.saveBrand({ primary: $("#br-primary").value, accent: $("#br-accent").value, style: $("#br-style").value, format: $("#br-format").value });
    toast("Setări imagine salvate");
  });
  $("#br-logo").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f || !f.type.startsWith("image/")) return;
    if (f.size > 3 * 1024 * 1024) return toast("Logo-ul e prea mare (max. 3 MB).");
    const old = Store.getSettings().brand.logoId;
    const id = await Store.Images.saveBlob(f);
    Store.saveBrand({ logoId: id });
    if (old) Store.Images.remove(old);
    renderLogo();
    toast("Logo salvat");
  });
  $("#br-logo-remove").addEventListener("click", async () => {
    const old = Store.getSettings().brand.logoId;
    Store.saveBrand({ logoId: null });
    if (old) await Store.Images.remove(old);
    renderLogo();
  });
  $("#br-test").addEventListener("click", () => {
    Store.saveBrand({ primary: $("#br-primary").value, accent: $("#br-accent").value, style: $("#br-style").value, format: $("#br-format").value });
    const svc = Store.getSettings().services[0] || "Mentenanță IT";
    openBrand({ headline: "Cele mai multe probleme IT pot fi prevenite înainte să apară.", service: svc });
  });

  // ---------- Cod PIN ----------
  async function sha(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("itc:" + text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function renderPin() {
    const on = !!Store.getPinHash();
    $("#pin-state").textContent = on ? "PIN activ pe acest dispozitiv." : "Fără PIN.";
    $("#pin-remove").hidden = !on;
  }
  $("#pin-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pin = $("#pin-new").value.trim();
    if (!/^\d{4,12}$/.test(pin)) return toast("PIN-ul trebuie să aibă 4–12 cifre.");
    const h = await sha(pin);
    Store.setPinHash(h);
    sessionStorage.setItem("itc-unlocked", h);
    $("#pin-new").value = "";
    renderPin();
    toast("PIN setat");
  });
  $("#pin-remove").addEventListener("click", () => {
    Store.setPinHash("");
    renderPin();
    toast("PIN eliminat");
  });

  // ---------- Notificări și aplicație ----------
  let swReg = null;
  let installEvt = null;
  function renderNotif() {
    const supported = "Notification" in window;
    const perm = supported ? Notification.permission : "unsupported";
    $("#n-status").textContent = { granted: "✓ Notificări active", denied: "Notificările sunt blocate din setările browserului.", default: "", unsupported: "Browserul nu suportă notificări." }[perm];
    $("#n-enable").hidden = perm === "granted" || perm === "unsupported";
  }
  $("#n-enable").addEventListener("click", async () => {
    await Notification.requestPermission();
    renderNotif();
    checkDue(true);
  });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvt = e;
    $("#n-install").hidden = false;
  });
  $("#n-install").addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    $("#n-install").hidden = true;
  });

  const NOTIFIED_KEY = "itc-notified";
  function notifyPending(list) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    let done = [];
    try {
      done = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "[]");
    } catch {}
    list
      .filter((a) => !done.includes(a.id))
      .forEach((a) => {
        const opts = {
          body: (a.text || "").replace(/\s+/g, " ").slice(0, 140),
          icon: "icon-192.png",
          badge: "icon-192.png",
          tag: a.id,
          requireInteraction: true,
          data: { id: a.id },
          actions: [
            { action: "yes", title: "✓ Da, publică" },
            { action: "no", title: "✕ Nu" },
          ],
        };
        const title = "De aprobat: " + a.title.slice(0, 60);
        if (swReg && swReg.showNotification) swReg.showNotification(title, opts);
        else {
          delete opts.actions;
          const n = new Notification(title, opts);
          n.onclick = () => {
            window.focus();
            showView("overview");
          };
        }
        done.push(a.id);
      });
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(done.slice(-200)));
  }

  function handleAction(action, id) {
    if (!id || !Store.getArticle(id)) return showView("overview");
    if (action === "yes") approve(id);
    else if (action === "no") reject(id);
    else showView("overview");
  }

  $("#company-form").addEventListener("submit", (e) => {
    e.preventDefault();
    Store.saveCompany({
      name: $("#c-name").value.trim(),
      website: $("#c-website").value.trim(),
      phone: $("#c-phone").value.trim(),
      email: $("#c-email").value.trim(),
    });
    Store.saveServices($("#c-services").value.split("\n").map((x) => x.trim()).filter(Boolean));
    document.activeElement.blur();
    render();
    toast("Setări salvate");
  });

  $("#ai-form").addEventListener("submit", (e) => {
    e.preventDefault();
    Store.saveAI({ apiKey: $("#ai-key").value.trim(), model: $("#ai-model").value.trim() || "claude-sonnet-5-5" });
    document.activeElement.blur();
    $("#g-engine").value = $("#plan-engine").value = defaultEngine();
    $("#g-extra-wrap").hidden = $("#g-engine").value !== "claude";
    toast("Setări AI salvate");
  });

  $("#ai-test").addEventListener("click", async () => {
    Store.saveAI({ apiKey: $("#ai-key").value.trim(), model: $("#ai-model").value.trim() || "claude-sonnet-5-5" });
    $("#ai-status").textContent = "Se testează…";
    try {
      await Generator.generate({ service: "Mentenanță IT", platform: "facebook", tone: "profesional", length: "scurt", engine: "claude" }, Store.getSettings());
      $("#ai-status").textContent = "✓ Conexiune reușită";
    } catch (err) {
      $("#ai-status").textContent = "✕ " + err.message;
    }
  });

  $("#channel-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#channel-name").value.trim();
    if (name) Store.addChannel(name);
    $("#channel-name").value = "";
    document.activeElement.blur();
    render();
  });

  $("#btn-export").addEventListener("click", async () => {
    const blob = new Blob([await Store.exportData()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dashboard-itc-backup-${toDateInput(new Date())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await Store.importData(await file.text());
      render();
      toast("Backup importat");
    } catch {
      toast("Fișierul nu este valid.");
    }
    e.target.value = "";
  });

  $("#btn-reset").addEventListener("click", async () => {
    if (confirm("Ștergi toate postările și imaginile? Setările firmei rămân. Acțiunea nu poate fi anulată.")) {
      await Store.reset();
      render();
      toast("Postări șterse");
    }
  });


  // ---------- Telefon (FreePBX) ----------
  const PH_LABEL = { off: "Deconectat", connecting: "Se conectează…", online: "Conectat", error: "Eroare" };
  const fmtDur = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const ICON = {
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    in: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 7 7 17M7 9v8h8"/></svg>',
    out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  };

  // tastatura
  const KEYS = [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", "+"], ["#", ""]];
  $("#ph-keypad").innerHTML = KEYS.map(([k, l]) => `<button type="button" class="key" data-key="${k}"><span>${k}</span><small>${l}</small></button>`).join("");
  $("#ph-keypad").addEventListener("click", (e) => {
    const b = e.target.closest("[data-key]");
    if (!b) return;
    const k = b.dataset.key;
    if (Phone.state().call && Phone.state().call.state === "active") Phone.dtmf(k);
    $("#ph-number").value += k;
    $("#ph-number").focus();
  });
  $("#ph-back").addEventListener("click", () => ($("#ph-number").value = $("#ph-number").value.slice(0, -1)));
  function dial(num) {
    try {
      Phone.call(num);
    } catch (e) {
      toast(e.message, 4000);
    }
  }
  $("#ph-call").addEventListener("click", () => dial($("#ph-number").value));
  $("#ph-number").addEventListener("keydown", (e) => e.key === "Enter" && dial($("#ph-number").value));
  $("#ph-clear").addEventListener("click", () => confirm("Ștergi istoricul apelurilor de pe acest dispozitiv?") && Phone.clearHistory());
  $("#ph-history").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dial]");
    if (b) dial(b.dataset.dial);
  });

  function renderPhone(st) {
    const label = PH_LABEL[st.status];
    const dot = $("#nav-phone-dot");
    dot.className = "ph-dot " + st.status;
    dot.title = label;
    $("#ph-status").innerHTML = `<span class="ph-dot ${st.status}"></span>${label}${st.status === "online" ? " · interior " + esc(Phone.getConfig().ext) : ""}`;
    $("#ph-badge").textContent = label;
    $("#ph-badge").className = "badge " + ({ online: "badge-published", error: "badge-rejected", connecting: "badge-scheduled" }[st.status] || "badge-draft");
    $("#ph-msg").textContent = st.error || "";
    $("#ph-hint").innerHTML = !Phone.configured()
      ? 'Telefonul nu e configurat. Completează datele în <a href="#" data-goto="settings">Setări → Telefon</a>.'
      : st.status === "online"
      ? "Scrie numărul și apasă Enter sau Sună. În timpul apelului, tastele trimit tonuri (de ex. pentru meniuri)."
      : esc(st.error || "Se conectează la centrală…");
    $("#ph-call").disabled = st.status !== "online" || !!st.call;

    renderCallLists();

    // bara de apel
    const bar = $("#call-bar");
    const c = st.call;
    bar.hidden = !c;
    if (!c) {
      $("#cb-transfer").hidden = true;
      return;
    }
    bar.className = "call-bar " + (c.dir === "in" && c.state === "ringing" ? "incoming" : "");
    $("#cb-icon").innerHTML = c.dir === "in" ? ICON.in : ICON.out;
    $("#cb-name").textContent = c.name || Phone.nameFor(c.number) || c.number;
    const stateText = {
      ringing: c.dir === "in" ? "Te sună… " + (c.name ? c.number : "") : "Sună…",
      calling: "Se apelează…",
      active: (c.held ? "În așteptare · " : c.muted ? "Microfon oprit · " : "") + fmtDur(Math.round((Date.now() - (c.start || Date.now())) / 1000)),
    }[c.state];
    $("#cb-state").textContent = stateText;
    const btns =
      c.dir === "in" && c.state === "ringing"
        ? `<button class="btn btn-yes" data-cb="answer">Răspunde</button><button class="btn btn-end" data-cb="hangup">Respinge</button>`
        : c.state === "active"
        ? `<button class="btn btn-sm ${c.muted ? "on" : ""}" data-cb="mute">${c.muted ? "Pornește microfonul" : "Mut"}</button>
           <button class="btn btn-sm ${c.held ? "on" : ""}" data-cb="hold">${c.held ? "Reia" : "Hold"}</button>
           <button class="btn btn-sm" data-cb="transfer">Transfer</button>
           <button class="btn btn-sm ${c.recording ? "rec" : ""}" data-cb="record">${c.recording ? "● Oprește înregistrarea" : "Înregistrează"}</button>
           <button class="btn btn-end" data-cb="hangup">Închide</button>`
        : `<button class="btn btn-end" data-cb="hangup">Anulează</button>`;
    const sig = c.state + c.muted + c.held + c.dir + !!c.recording;
    if ($("#cb-actions").dataset.sig !== sig) {
      $("#cb-actions").innerHTML = btns;
      $("#cb-actions").dataset.sig = sig;
    }
  }
  $("#cb-actions").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cb]");
    if (!b) return;
    const a = b.dataset.cb;
    if (a === "answer") Phone.answer();
    if (a === "hangup") Phone.hangup();
    if (a === "mute") Phone.toggleMute();
    if (a === "hold") Phone.toggleHold();
    if (a === "record") Phone.toggleRecord();
    if (a === "transfer") {
      $("#cb-transfer").hidden = !$("#cb-transfer").hidden;
      $("#cb-transfer-num").focus();
    }
  });
  $("#cb-transfer-go").addEventListener("click", () => {
    Phone.transfer($("#cb-transfer-num").value);
    $("#cb-transfer").hidden = true;
    toast("Apel transferat");
  });
  Phone.onChange(renderPhone);
  setInterval(() => Phone.state().call && Phone.state().call.state === "active" && renderPhone(Phone.state()), 1000);
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-goto]");
    if (g) {
      e.preventDefault();
      showView(g.dataset.goto);
      if (g.dataset.goto === "settings") $("#phone-panel").scrollIntoView({ behavior: "smooth" });
    }
  });

  // ---------- Istoric și contacte ----------
  let ptab = "history";
  let hfilter = "all";
  const q = () => $("#ph-search").value.trim().toLowerCase();
  const matchQ = (...vals) => !q() || vals.some((v) => String(v || "").toLowerCase().includes(q()) || String(v || "").replace(/\D/g, "").includes(q().replace(/\D/g, "") || "\u0000"));

  function renderCallLists() {
    const all = Phone.history();
    const list = all
      .filter((c) => hfilter === "all" || (hfilter === "missed" ? c.missed : hfilter === "in" ? c.dir === "in" && !c.missed : c.dir === "out"))
      .map((c) => ({ ...c, label: Phone.nameFor(c.number) || c.name }))
      .filter((c) => matchQ(c.label, c.number))
      .slice(0, 150);
    $("#ph-history").innerHTML = list.length
      ? list
          .map((c) => {
            const cls = c.missed ? "missed" : c.dir;
            const what = c.missed ? (c.cause === "DND" ? "Respins (Nu deranja)" : "Pierdut") : c.elsewhere ? "Preluat de alt interior" : c.failed ? "Nepreluat" : c.dir === "in" ? "Primit" : "Efectuat";
            return `<li class="call-row ${cls}">
              <span class="call-ic">${c.dir === "in" ? ICON.in : ICON.out}</span>
              <span class="call-who"><strong>${esc(c.label || c.number)}</strong><span class="muted small">${c.label ? esc(c.number) + " · " : ""}${what}${c.dur ? " · " + fmtDur(c.dur) : ""}</span></span>
              <span class="muted small nowrap">${fmtDate(new Date(c.at).toISOString())}</span>
              <button class="btn btn-sm" data-dial="${esc(c.number)}" title="Sună">${ICON.phone}</button>
            </li>`;
          })
          .join("")
      : `<li class="empty-row">${all.length ? "Niciun apel pentru filtrul ales." : "Niciun apel încă. Poți importa istoricul din MicroSIP în Setări → Telefon."}</li>`;

    const cs = Phone.contacts()
      .filter((c) => matchQ(c.name, c.number, c.mobile, c.phone, c.comment))
      .sort((a, b) => (b.starred - a.starred) || a.name.localeCompare(b.name, "ro"));
    $("#ph-contacts-count").textContent = Phone.contacts().length || "";
    $("#ph-contacts").innerHTML = cs.length
      ? cs
          .map(
            (c) => `<li class="call-row contact">
              <span class="avatar">${esc((c.name || "?").trim().charAt(0).toUpperCase())}</span>
              <span class="call-who"><strong>${c.starred ? "★ " : ""}${esc(c.name)}</strong><span class="muted small">${esc([c.number, c.mobile].filter(Boolean).join(" · "))}${c.comment ? " · " + esc(c.comment) : ""}</span></span>
              <button class="btn btn-sm" data-cedit="${c.id}">Editează</button>
              <button class="btn btn-sm" data-dial="${esc(c.number || c.mobile)}" title="Sună">${ICON.phone}</button>
            </li>`
          )
          .join("")
      : `<li class="empty-row">${Phone.contacts().length ? "Niciun contact găsit." : "Nu ai contacte. Importă-le din MicroSIP (Setări → Telefon) sau adaugă unul nou."}</li>`;
  }
  $$("[data-ptab]").forEach((b) =>
    b.addEventListener("click", () => {
      ptab = b.dataset.ptab;
      $$("[data-ptab]").forEach((x) => x.classList.toggle("active", x === b));
      $("#ph-history").hidden = ptab !== "history";
      $("#ph-hfilter").hidden = ptab !== "history";
      $("#ph-clear").hidden = ptab !== "history";
      $("#ph-contacts").hidden = ptab !== "contacts";
      $("#ph-add-contact").hidden = ptab !== "contacts";
      renderCallLists();
    })
  );
  $$("[data-hf]").forEach((b) =>
    b.addEventListener("click", () => {
      hfilter = b.dataset.hf;
      $$("[data-hf]").forEach((x) => x.classList.toggle("active", x === b));
      renderCallLists();
    })
  );
  $("#ph-search").addEventListener("input", renderCallLists);
  $$("[data-quick]").forEach((b) =>
    b.addEventListener("click", () => {
      const code = b.dataset.quick;
      if (code === "**") {
        $("#ph-number").value = "**";
        $("#ph-number").focus();
        toast("Scrie interiorul care sună, apoi apasă Sună.");
      } else dial(code);
    })
  );

  // fereastra contact
  function openContact(c) {
    const x = c || { name: "", number: $("#ph-number").value || "", mobile: "", email: "", comment: "", starred: false };
    $("#cm-title").textContent = c ? "Editează contactul" : "Contact nou";
    $("#cm-id").value = x.id || "";
    $("#cm-name").value = x.name || "";
    $("#cm-number").value = x.number || "";
    $("#cm-mobile").value = x.mobile || "";
    $("#cm-email").value = x.email || "";
    $("#cm-comment").value = x.comment || "";
    $("#cm-starred").checked = !!x.starred;
    $("#cm-delete").hidden = !c;
    $("#contactm").hidden = false;
    $("#cm-name").focus();
  }
  $("#ph-add-contact").addEventListener("click", () => openContact());
  $("#ph-contacts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cedit]");
    if (b) openContact(Phone.contacts().find((c) => c.id === b.dataset.cedit));
  });
  $("#ph-contacts").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dial]");
    if (b) dial(b.dataset.dial);
  });
  $("#contact-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("#cm-id").value;
    const prev = id ? Phone.contacts().find((c) => c.id === id) : {};
    Phone.upsertContact({
      ...prev,
      id: id || undefined,
      name: $("#cm-name").value.trim(),
      number: $("#cm-number").value.trim(),
      mobile: $("#cm-mobile").value.trim(),
      email: $("#cm-email").value.trim(),
      comment: $("#cm-comment").value.trim(),
      starred: $("#cm-starred").checked,
    });
    $("#contactm").hidden = true;
    toast("Contact salvat");
  });
  $("#cm-delete").addEventListener("click", () => {
    const id = $("#cm-id").value;
    if (id && confirm("Ștergi acest contact?")) {
      Phone.deleteContact(id);
      $("#contactm").hidden = true;
      toast("Contact șters");
    }
  });

  // Nu deranja (rapid) + import
  $("#ph-dnd-quick").addEventListener("change", () => {
    Phone.saveConfig({ dnd: $("#ph-dnd-quick").checked });
    $("#ph-dnd").checked = $("#ph-dnd-quick").checked;
    toast($("#ph-dnd-quick").checked ? "Nu deranja: apelurile primite sunt respinse automat." : "Nu deranja oprit.");
  });
  $("#ph-import").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    try {
      const r = await Phone.importMicroSIP(files);
      if (r.account) {
        const c = Phone.getConfig();
        const d = r.account.domain;
        Phone.saveConfig({
          domain: c.domain || d,
          wss: c.wss || `wss://${d}:8089/ws`,
          ext: c.ext || r.account.ext,
          name: c.name || r.account.name,
        });
        fillPhoneForm();
      }
      toast(`Importat din MicroSIP: ${r.contacts} contacte, ${r.calls} apeluri${r.account ? ", datele contului (fără parolă)" : ""}.`, 6000);
    } catch (err) {
      toast("Fișierele nu au putut fi citite: " + err.message, 6000);
    }
  });

  // setări telefon
  function fillPhoneForm() {
    const c = Phone.getConfig();
    $("#ph-wss").value = c.wss || "";
    $("#ph-domain").value = c.domain || "";
    $("#ph-ext").value = c.ext || "";
    $("#ph-pass").value = c.password || "";
    $("#ph-name").value = c.name || "";
    $("#ph-stun").value = c.stun || "";
    $("#ph-auto").checked = c.auto !== false;
    $("#ph-dnd").checked = $("#ph-dnd-quick").checked = !!c.dnd;
    $("#ph-aa").checked = !!c.autoAnswer;
  }
  $("#ph-domain").addEventListener("change", () => {
    const d = $("#ph-domain").value.trim();
    if (d && !$("#ph-wss").value.trim()) $("#ph-wss").value = `wss://${d}:8089/ws`;
  });
  $("#ph-form").addEventListener("submit", (e) => {
    e.preventDefault();
    let wss = $("#ph-wss").value.trim();
    const domain = $("#ph-domain").value.trim().replace(/^sips?:/, "").replace(/\/.*$/, "");
    if (!wss && domain) wss = `wss://${domain}:8089/ws`;
    if (wss && !/^wss:\/\//.test(wss)) return toast("Adresa trebuie să înceapă cu wss:// (conexiune securizată).", 5000);
    Phone.saveConfig({
      wss,
      domain,
      ext: $("#ph-ext").value.trim(),
      password: $("#ph-pass").value,
      name: $("#ph-name").value.trim(),
      stun: $("#ph-stun").value.trim(),
      auto: $("#ph-auto").checked,
      dnd: $("#ph-dnd").checked,
      autoAnswer: $("#ph-aa").checked,
    });
    document.activeElement.blur();
    fillPhoneForm();
    Phone.connect();
    toast("Se conectează la centrală…");
  });
  $("#ph-disconnect").addEventListener("click", () => {
    Phone.disconnect();
    toast("Telefon deconectat");
  });

  // ---------- Start ----------
  function checkDue(silent) {
    const pending = Store.getArticles().filter(isPending);
    if (!silent && pending.length > lastPending) toast("Ai o postare nouă de aprobat.", 5000);
    lastPending = pending.length;
    notifyPending(pending);
    renderOverview();
  }
  let lastPending = 0;

  function start() {
    $("#g-engine").value = $("#plan-engine").value = defaultEngine();
    $("#g-extra-wrap").hidden = $("#g-engine").value !== "claude";
    render();
    renderMeta();
    renderLogo();
    renderPin();
    renderNotif();
    fillPhoneForm();
    renderPhone(Phone.state());
    if (Phone.configured() && Phone.getConfig().auto !== false) Phone.connect();
    lastPending = Store.getArticles().filter(isPending).length;
    checkDue(true);
    setInterval(() => checkDue(false), 60000);
    document.addEventListener("visibilitychange", () => !document.hidden && checkDue(false));

    // acțiune venită dintr-o notificare (aplicația era închisă)
    const q = new URLSearchParams(location.search);
    if (q.get("do")) {
      history.replaceState(null, "", location.pathname);
      handleAction(q.get("do"), q.get("id"));
    }
    // încălzește conexiunea Facebook, ca „Da” să meargă repede
    const m = Store.getSettings().meta;
    if (m.appId) Meta.status(m.appId).catch(() => {});
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("sw.js")
      .then((r) => (swReg = r))
      .catch(() => {});
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "notif-action") handleAction(e.data.action, e.data.id);
    });
    navigator.serviceWorker.ready.then((r) => (swReg = r)).catch(() => {});
  }

  // blocare cu PIN
  const pinHash = Store.getPinHash();
  if (pinHash && sessionStorage.getItem("itc-unlocked") !== pinHash) {
    $("#lock").hidden = false;
    $("#lock-pin").focus();
    $("#lock-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if ((await sha($("#lock-pin").value.trim())) === pinHash) {
        sessionStorage.setItem("itc-unlocked", pinHash);
        $("#lock").hidden = true;
        start();
      } else {
        $("#lock-err").textContent = "PIN greșit.";
        $("#lock-pin").value = "";
      }
    });
  } else start();
})();
