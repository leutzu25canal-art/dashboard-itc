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
    return Storage.getSettings().ai.apiKey ? "claude" : "local";
  }

  // ---------- Previzualizare postare ----------
  async function renderPreview(el, { text, hashtags, imageId }) {
    const s = Storage.getSettings();
    const url = await Storage.Images.url(imageId);
    const body = esc(text || "").replace(/\n/g, "<br>");
    const tags = esc(hashtags || "");
    el.innerHTML = `
      <div class="pp-head">
        <span class="pp-avatar">ITC</span>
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
      const url = await Storage.Images.url(id);
      img.src = url || "";
      img.hidden = !url;
      hint.hidden = !!url;
      removeBtn.hidden = !url;
    }
    async function handle(file) {
      if (!file || !file.type.startsWith("image/")) return toast("Alege un fișier imagine (JPG, PNG).");
      try {
        const id = await Storage.Images.save(file);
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
    const services = Storage.getSettings().services;
    ["#g-service", "#f-service"].forEach((sel) => {
      const el = $(sel);
      const val = el.value;
      el.innerHTML = services.map((s) => `<option>${esc(s)}</option>`).join("");
      if (services.includes(val)) el.value = val;
    });
  }

  function channelChips(container, selected) {
    container.innerHTML = Storage.getChannels()
      .map((c) => `<label class="chip"><input type="checkbox" value="${esc(c)}" ${selected.includes(c) ? "checked" : ""}/>${esc(c)}</label>`)
      .join("");
  }
  const checkedValues = (container) => [...container.querySelectorAll("input:checked")].map((i) => i.value);

  // ---------- Prezentare generală + aprobare ----------
  async function renderOverview() {
    const arts = Storage.getArticles();
    const pending = arts.filter(isPending).sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt));
    const count = (s) => arts.filter((a) => a.status === s).length;

    $("#today-label").textContent = "Azi este " + new Date().toLocaleDateString("ro-RO", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ".";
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
      list.innerHTML = `<div class="empty-row pad">Nimic de aprobat azi. 👍</div>`;
    } else {
      const cards = await Promise.all(
        pending.map(async (a) => {
          const url = await Storage.Images.url(a.imageId);
          const overdue = new Date(a.publishAt) < new Date(new Date().setHours(0, 0, 0, 0));
          return `
          <div class="approval-card">
            <div class="ac-img">${url ? `<img src="${url}" alt="" />` : `<button class="ac-noimg" data-edit="${a.id}">+ Adaugă imagine</button>`}</div>
            <div class="ac-body">
              <div class="ac-meta">${fmtDate(a.publishAt)} ${overdue ? '<span class="badge badge-rejected">Întârziată</span>' : ""} · ${esc((a.channels || []).join(", ") || "fără canale")}</div>
              <div class="ac-title">${esc(a.title)}</div>
              <div class="ac-text">${esc(a.text || "").slice(0, 260)}${(a.text || "").length > 260 ? "…" : ""}</div>
              <div class="ac-actions">
                <button class="btn btn-yes" data-yes="${a.id}">✓ Da, publică</button>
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

    const act = Storage.getActivity().slice(0, 8);
    $("#activity-list").innerHTML = act.length
      ? act.map((x) => `<li><span>${esc(x.text)}</span><span class="muted nowrap">${fmtDate(x.at)}</span></li>`).join("")
      : `<li class="empty-row">Nicio activitate încă.</li>`;
  }

  async function approve(id) {
    const a = Storage.getArticle(id);
    if (!a) return;
    Storage.saveArticle({ ...a, status: "published", publishedAt: new Date().toISOString() }, `Aprobat și publicat: „${a.title}”`);
    render();
    openReady(id);
  }
  function reject(id) {
    const a = Storage.getArticle(id);
    if (!a) return;
    Storage.saveArticle({ ...a, status: "rejected" }, `Respins: „${a.title}”`);
    render();
    toast("Postare respinsă");
  }
  async function regenerate(id) {
    const a = Storage.getArticle(id);
    if (!a) return;
    toast("Se generează textul…", 8000);
    try {
      const out = await Generator.generate(
        { service: a.service || Storage.getSettings().services[0], platform: "ambele", tone: a.tone || "profesional", length: a.length || "mediu", engine: defaultEngine() },
        Storage.getSettings()
      );
      Storage.saveArticle({ ...a, ...out }, `Text regenerat: „${out.title}”`);
      render();
      toast("Text nou generat");
    } catch (e) {
      toast(e.message, 5000);
    }
  }

  // ---------- Gata de postat ----------
  let readyId = null;
  async function openReady(id) {
    readyId = id;
    const a = Storage.getArticle(id);
    await renderPreview($("#ready-preview"), a);
    $("#ready-download").hidden = !a.imageId;
    $("#ready").hidden = false;
  }
  $("#ready-copy").addEventListener("click", () => copy(fullText(Storage.getArticle(readyId))));
  $("#ready-download").addEventListener("click", async () => {
    const a = Storage.getArticle(readyId);
    const blob = await Storage.Images.blob(a.imageId);
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `postare-${toDateInput(new Date(a.publishAt || Date.now()))}.jpg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  // ---------- Generator ----------
  let genOpts = null;
  const genImage = setupDropzone({
    zone: $("#r-drop"),
    input: $("#r-file"),
    img: $("#r-img"),
    hint: $("#r-drop-hint"),
    removeBtn: $("#r-img-remove"),
    onChange: () => updateGenPreview(),
  });
  function updateGenPreview() {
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
    };
    const btns = [$("#g-submit"), $("#r-regen")];
    btns.forEach((b) => (b.disabled = true));
    $("#g-submit").textContent = "Se generează…";
    try {
      const out = await Generator.generate(genOpts, Storage.getSettings());
      $("#r-title").value = out.title;
      $("#r-text").value = out.text;
      $("#r-hashtags").value = out.hashtags;
      if (!$("#r-date").value) $("#r-date").value = defaultDate();
      if (!$("#r-channels").children.length) {
        const pl = genOpts.platform;
        const sel = Storage.getChannels().filter((c) => pl === "ambele" || c.toLowerCase() === pl);
        channelChips($("#r-channels"), sel.length ? sel : Storage.getChannels());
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
    Storage.saveArticle({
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
    const settings = Storage.getSettings();
    if (!settings.services.length) return toast("Adaugă servicii în Setări.");
    const engine = $("#plan-engine").value;
    const toneSel = $("#plan-tone").value;
    const length = $("#plan-length").value;

    // continuă rotația de unde a rămas ultima postare programată
    const last = Storage.getArticles().filter((a) => a.service).sort((a, b) => new Date(b.publishAt || 0) - new Date(a.publishAt || 0))[0];
    let idx = last ? (settings.services.indexOf(last.service) + 1) % settings.services.length : 0;

    const btn = $("#plan-submit");
    btn.disabled = true;
    let made = 0;
    try {
      for (const d of dates) {
        btn.textContent = `Se generează ${made + 1} din ${dates.length}…`;
        const service = settings.services[idx % settings.services.length];
        const tone = toneSel === "mix" ? TONES[made % TONES.length] : toneSel;
        const out = await Generator.generate({ service, platform: "ambele", tone, length, engine }, settings);
        Storage.saveArticle(
          { ...out, service, tone, length, imageId: null, channels: [...settings.channels], status: "scheduled", publishAt: d.toISOString() },
          `Programat automat: „${out.title}”`
        );
        idx++;
        made++;
      }
      toast(`${made} postări programate. Adaugă imaginile din Postări.`, 4000);
    } catch (err) {
      toast(`${made} create, apoi eroare: ${err.message}`, 6000);
    } finally {
      btn.disabled = false;
      btn.textContent = "Generează și programează";
      render();
    }
  });

  // ---------- Postări ----------
  async function renderArticles() {
    const q = $("#search").value.trim().toLowerCase();
    const st = $("#filter-status").value;
    const im = $("#filter-image").value;
    const rows = Storage.getArticles()
      .filter((a) => st === "all" || a.status === st)
      .filter((a) => im === "all" || !a.imageId)
      .filter((a) => !q || [a.title, a.text, a.hashtags].join(" ").toLowerCase().includes(q))
      .sort((a, b) => new Date(b.publishAt || b.updatedAt) - new Date(a.publishAt || a.updatedAt));

    const html = await Promise.all(
      rows.map(async (a) => {
        const url = await Storage.Images.url(a.imageId);
        return `
      <tr>
        <td class="thumb-cell">${url ? `<img class="thumb" src="${url}" alt="" />` : `<button class="thumb thumb-empty" data-edit="${a.id}" title="Adaugă imagine">+</button>`}</td>
        <td class="title-cell">${esc(a.title)}<div class="muted small">${esc(a.service || "")}</div></td>
        <td>${badge(a.status)}${isPending(a) ? ' <span class="badge badge-pending">De aprobat</span>' : ""}</td>
        <td>${esc((a.channels || []).join(", ")) || "—"}</td>
        <td>${fmtDate(a.publishAt)}</td>
        <td class="right">
          <span class="row-actions">
            ${isPending(a) ? `<button class="btn btn-sm btn-yes" data-yes="${a.id}">Da</button><button class="btn btn-sm btn-no" data-no="${a.id}">Nu</button>` : ""}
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
    Storage.getArticles().forEach((a) => {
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
            `<div class="cal-item ${a.status}" data-edit="${a.id}" title="${esc(a.title)}">${a.imageId ? "" : "○ "}${new Date(a.publishAt).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })} ${esc(a.service || a.title)}</div>`
        )
        .join("");
      html += `<div class="${cls}"><span class="cal-num">${d.getDate()}</span>${items}</div>`;
    }
    $("#calendar").innerHTML = html;
  }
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
    renderPreview($("#f-preview"), { text: $("#f-text").value, hashtags: $("#f-hashtags").value, imageId: edImage.get() });
  }
  ["#f-text", "#f-hashtags"].forEach((s) => $(s).addEventListener("input", updateEdPreview));

  function openEditor(article) {
    const a = article || {
      title: "",
      text: "",
      hashtags: "",
      service: Storage.getSettings().services[0],
      imageId: null,
      channels: Storage.getChannels(),
      status: "draft",
      publishAt: "",
    };
    fillServiceSelects();
    $("#editor-title").textContent = article ? "Editează postarea" : "Postare nouă";
    $("#f-id").value = a.id || "";
    $("#f-title").value = a.title || "";
    $("#f-service").value = a.service || Storage.getSettings().services[0];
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
    if (!edSaved && cur && cur !== edOriginalImage) await Storage.Images.remove(cur);
  }

  $("#f-regen").addEventListener("click", async () => {
    const btn = $("#f-regen");
    btn.disabled = true;
    btn.textContent = "Se generează…";
    try {
      const out = await Generator.generate(
        { service: $("#f-service").value, platform: "ambele", tone: "profesional", length: "mediu", engine: defaultEngine() },
        Storage.getSettings()
      );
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
    const prev = id ? Storage.getArticle(id) : {};
    const imageId = edImage.get();
    Storage.saveArticle({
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
    if (edOriginalImage && edOriginalImage !== imageId && !Storage.getArticles().some((a) => a.imageId === edOriginalImage)) {
      await Storage.Images.remove(edOriginalImage);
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
  ["editor", "ready"].forEach((id) =>
    $("#" + id).addEventListener("mousedown", (e) => {
      if (e.target.id === id) id === "editor" ? closeEditor() : ($("#" + id).hidden = true);
    })
  );
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeEditor();
    $("#ready").hidden = true;
  });

  // ---------- Acțiuni delegate ----------
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-edit],[data-del],[data-dup],[data-rmch],[data-yes],[data-no],[data-regen],[data-copy]");
    if (!t) return;
    e.preventDefault();
    const d = t.dataset;
    if (d.edit) openEditor(Storage.getArticle(d.edit));
    if (d.yes) approve(d.yes);
    if (d.no) reject(d.no);
    if (d.regen) regenerate(d.regen);
    if (d.copy) copy(fullText(Storage.getArticle(d.copy)));
    if (d.del) {
      const a = Storage.getArticle(d.del);
      if (a && confirm(`Ștergi postarea „${a.title}”?`)) {
        await Storage.deleteArticle(a.id);
        render();
        toast("Postare ștearsă");
      }
    }
    if (d.dup) {
      const a = Storage.getArticle(d.dup);
      Storage.saveArticle({ ...a, id: undefined, title: a.title + " (copie)", status: "draft", publishAt: "" });
      render();
      toast("Postare duplicată");
    }
    if (d.rmch) {
      Storage.removeChannel(d.rmch);
      render();
    }
  });

  // ---------- Setări ----------
  function renderSettings() {
    const s = Storage.getSettings();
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
  }

  $("#company-form").addEventListener("submit", (e) => {
    e.preventDefault();
    Storage.saveCompany({
      name: $("#c-name").value.trim(),
      website: $("#c-website").value.trim(),
      phone: $("#c-phone").value.trim(),
      email: $("#c-email").value.trim(),
    });
    Storage.saveServices($("#c-services").value.split("\n").map((x) => x.trim()).filter(Boolean));
    document.activeElement.blur();
    render();
    toast("Setări salvate");
  });

  $("#ai-form").addEventListener("submit", (e) => {
    e.preventDefault();
    Storage.saveAI({ apiKey: $("#ai-key").value.trim(), model: $("#ai-model").value.trim() || "claude-sonnet-5-5" });
    document.activeElement.blur();
    $("#g-engine").value = $("#plan-engine").value = defaultEngine();
    $("#g-extra-wrap").hidden = $("#g-engine").value !== "claude";
    toast("Setări AI salvate");
  });

  $("#ai-test").addEventListener("click", async () => {
    Storage.saveAI({ apiKey: $("#ai-key").value.trim(), model: $("#ai-model").value.trim() || "claude-sonnet-5-5" });
    $("#ai-status").textContent = "Se testează…";
    try {
      await Generator.generate({ service: "Mentenanță IT", platform: "facebook", tone: "profesional", length: "scurt", engine: "claude" }, Storage.getSettings());
      $("#ai-status").textContent = "✓ Conexiune reușită";
    } catch (err) {
      $("#ai-status").textContent = "✕ " + err.message;
    }
  });

  $("#channel-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#channel-name").value.trim();
    if (name) Storage.addChannel(name);
    $("#channel-name").value = "";
    document.activeElement.blur();
    render();
  });

  $("#btn-export").addEventListener("click", async () => {
    const blob = new Blob([await Storage.exportData()], { type: "application/json" });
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
      await Storage.importData(await file.text());
      render();
      toast("Backup importat");
    } catch {
      toast("Fișierul nu este valid.");
    }
    e.target.value = "";
  });

  $("#btn-reset").addEventListener("click", async () => {
    if (confirm("Ștergi toate postările și imaginile? Setările firmei rămân. Acțiunea nu poate fi anulată.")) {
      await Storage.reset();
      render();
      toast("Postări șterse");
    }
  });

  // ---------- Start ----------
  $("#g-engine").value = $("#plan-engine").value = defaultEngine();
  $("#g-extra-wrap").hidden = $("#g-engine").value !== "claude";
  render();

  // Verifică în fiecare minut dacă a venit ora unei postări programate.
  let lastPending = Storage.getArticles().filter(isPending).length;
  setInterval(() => {
    const n = Storage.getArticles().filter(isPending).length;
    if (n > lastPending) toast("Ai o postare nouă de aprobat.", 5000);
    lastPending = n;
    renderOverview();
  }, 60000);
})();
