/* Dashboard ITC — logica interfeței */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const STATUS_LABEL = { draft: "Ciornă", scheduled: "Programat", published: "Publicat" };
  const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
  const DOW = ["Lun", "Mar", "Mie", "Joi", "Vin", "Sâm", "Dum"];

  let calCursor = new Date();
  calCursor.setDate(1);

  // ---------- Utilitare ----------
  const esc = (s = "") =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return "—";
    return d.toLocaleString("ro-RO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), 2400);
  }

  const badge = (status) => `<span class="badge badge-${status}">${STATUS_LABEL[status] || status}</span>`;

  // Articolele programate a căror dată a trecut devin „publicate”.
  // (Simulare locală — publicarea reală se va face de backend.)
  function autoPublish() {
    const now = Date.now();
    let changed = 0;
    Storage.getArticles().forEach((a) => {
      if (a.status === "scheduled" && a.publishAt && new Date(a.publishAt).getTime() <= now) {
        Storage.saveArticle({ ...a, status: "published" });
        changed++;
      }
    });
    if (changed) toast(`${changed} articol(e) marcat(e) ca publicat(e)`);
  }

  // ---------- Navigare ----------
  function showView(name) {
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    render();
  }
  $$(".nav-item").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

  // ---------- Randare ----------
  function render() {
    renderOverview();
    renderArticles();
    renderCalendar();
    renderChannels();
  }

  function renderOverview() {
    const arts = Storage.getArticles();
    const count = (s) => arts.filter((a) => a.status === s).length;
    $("#stat-total").textContent = arts.length;
    $("#stat-draft").textContent = count("draft");
    $("#stat-scheduled").textContent = count("scheduled");
    $("#stat-published").textContent = count("published");

    const upcoming = arts
      .filter((a) => a.status === "scheduled" && a.publishAt)
      .sort((a, b) => new Date(a.publishAt) - new Date(b.publishAt))
      .slice(0, 5);
    $("#upcoming-list").innerHTML = upcoming.length
      ? upcoming
          .map(
            (a) => `<li><a href="#" data-edit="${a.id}">${esc(a.title)}</a><span class="muted">${fmtDate(a.publishAt)}</span></li>`
          )
          .join("")
      : `<li class="empty-row">Nicio publicare programată.</li>`;

    const act = Storage.getActivity().slice(0, 8);
    $("#activity-list").innerHTML = act.length
      ? act.map((x) => `<li><span>${esc(x.text)}</span><span class="muted">${fmtDate(x.at)}</span></li>`).join("")
      : `<li class="empty-row">Nicio activitate încă.</li>`;
  }

  function renderArticles() {
    const q = $("#search").value.trim().toLowerCase();
    const st = $("#filter-status").value;
    const rows = Storage.getArticles()
      .filter((a) => st === "all" || a.status === st)
      .filter((a) => !q || a.title.toLowerCase().includes(q) || (a.tags || []).some((t) => t.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    $("#articles-body").innerHTML = rows
      .map(
        (a) => `
      <tr>
        <td class="title-cell">${esc(a.title)}<div>${(a.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div></td>
        <td>${badge(a.status)}</td>
        <td>${esc((a.channels || []).join(", ")) || "—"}</td>
        <td>${fmtDate(a.publishAt)}</td>
        <td class="right">
          <span class="row-actions">
            <button class="btn btn-sm" data-edit="${a.id}">Editează</button>
            <button class="btn btn-sm" data-dup="${a.id}">Duplică</button>
            <button class="btn btn-sm btn-danger" data-del="${a.id}">Șterge</button>
          </span>
        </td>
      </tr>`
      )
      .join("");
    $("#articles-empty").hidden = rows.length > 0;
  }

  function renderCalendar() {
    const y = calCursor.getFullYear();
    const m = calCursor.getMonth();
    $("#cal-title").textContent = `${MONTHS[m]} ${y}`;

    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7; // luni = 0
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
        .map((a) => `<div class="cal-item ${a.status}" data-edit="${a.id}" title="${esc(a.title)}">${esc(a.title)}</div>`)
        .join("");
      html += `<div class="${cls}"><span class="cal-num">${d.getDate()}</span>${items}</div>`;
    }
    $("#calendar").innerHTML = html;
  }

  function renderChannels() {
    const ch = Storage.getChannels();
    $("#channels-list").innerHTML = ch.length
      ? ch.map((c) => `<li><span>${esc(c)}</span><button class="btn btn-sm btn-danger" data-rmch="${esc(c)}">Elimină</button></li>`).join("")
      : `<li class="empty-row">Niciun canal definit.</li>`;
  }

  // ---------- Editor ----------
  function toLocalInput(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function openEditor(article) {
    const a = article || { title: "", excerpt: "", content: "", image: "", tags: [], channels: [], status: "draft", publishAt: "" };
    $("#editor-title").textContent = article ? "Editează articol" : "Articol nou";
    $("#f-id").value = a.id || "";
    $("#f-title").value = a.title;
    $("#f-excerpt").value = a.excerpt || "";
    $("#f-content").value = a.content || "";
    $("#f-image").value = a.image || "";
    $("#f-tags").value = (a.tags || []).join(", ");
    $("#f-status").value = a.status;
    $("#f-date").value = toLocalInput(a.publishAt);
    $("#f-channels").innerHTML = Storage.getChannels()
      .map(
        (c) =>
          `<label class="chip"><input type="checkbox" value="${esc(c)}" ${(a.channels || []).includes(c) ? "checked" : ""}/>${esc(c)}</label>`
      )
      .join("");
    $("#editor").hidden = false;
    $("#f-title").focus();
  }

  function closeEditor() {
    $("#editor").hidden = true;
  }

  $("#article-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const status = $("#f-status").value;
    const dateVal = $("#f-date").value;
    if (status === "scheduled" && !dateVal) {
      toast("Alege data și ora pentru un articol programat.");
      return;
    }
    const article = {
      id: $("#f-id").value || undefined,
      title: $("#f-title").value.trim(),
      excerpt: $("#f-excerpt").value.trim(),
      content: $("#f-content").value,
      image: $("#f-image").value.trim(),
      tags: $("#f-tags").value.split(",").map((t) => t.trim()).filter(Boolean),
      channels: [...$$("#f-channels input:checked")].map((i) => i.value),
      status,
      publishAt: dateVal ? new Date(dateVal).toISOString() : status === "published" ? new Date().toISOString() : "",
    };
    Storage.saveArticle(article);
    closeEditor();
    render();
    toast("Articol salvat");
  });

  $("#btn-new").addEventListener("click", () => openEditor());
  $("#editor-close").addEventListener("click", closeEditor);
  $("#editor-cancel").addEventListener("click", closeEditor);
  $("#editor").addEventListener("click", (e) => e.target.id === "editor" && closeEditor());
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeEditor());

  // ---------- Acțiuni delegate ----------
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-edit],[data-del],[data-dup],[data-rmch]");
    if (!t) return;
    e.preventDefault();
    if (t.dataset.edit) openEditor(Storage.getArticle(t.dataset.edit));
    if (t.dataset.del) {
      const a = Storage.getArticle(t.dataset.del);
      if (a && confirm(`Ștergi articolul „${a.title}”?`)) {
        Storage.deleteArticle(a.id);
        render();
        toast("Articol șters");
      }
    }
    if (t.dataset.dup) {
      const a = Storage.getArticle(t.dataset.dup);
      Storage.saveArticle({ ...a, id: undefined, title: a.title + " (copie)", status: "draft", publishAt: "" });
      render();
      toast("Articol duplicat");
    }
    if (t.dataset.rmch) {
      Storage.removeChannel(t.dataset.rmch);
      render();
    }
  });

  // ---------- Filtre ----------
  $("#search").addEventListener("input", renderArticles);
  $("#filter-status").addEventListener("change", renderArticles);

  // ---------- Calendar ----------
  $("#cal-prev").addEventListener("click", () => { calCursor.setMonth(calCursor.getMonth() - 1); renderCalendar(); });
  $("#cal-next").addEventListener("click", () => { calCursor.setMonth(calCursor.getMonth() + 1); renderCalendar(); });
  $("#cal-today").addEventListener("click", () => { calCursor = new Date(); calCursor.setDate(1); renderCalendar(); });

  // ---------- Setări ----------
  $("#channel-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#channel-name").value.trim();
    if (name) Storage.addChannel(name);
    $("#channel-name").value = "";
    render();
  });

  $("#btn-export").addEventListener("click", () => {
    const blob = new Blob([Storage.exportData()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dashboard-itc-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("#import-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      Storage.importData(await file.text());
      render();
      toast("Date importate");
    } catch {
      toast("Fișierul nu este valid.");
    }
    e.target.value = "";
  });

  $("#btn-reset").addEventListener("click", () => {
    if (confirm("Ștergi toate articolele și setările? Acțiunea nu poate fi anulată.")) {
      Storage.reset();
      render();
      toast("Date șterse");
    }
  });

  // ---------- Start ----------
  autoPublish();
  render();
  setInterval(() => { autoPublish(); render(); }, 60000);
})();
