/**
 * Imagini de brand IT&C TECH, desenate în browser (canvas), fără cost.
 * Stiluri: "albastru" (fundal colorat), "deschis" (fundal alb), "foto" (poza ta + titlu peste).
 */
const Brand = (() => {
  const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  const strip = (s) =>
    String(s || "")
      .replace(/[\p{Extended_Pictographic}️‍]/gu, "")
      .replace(/\s+/g, " ")
      .trim();

  // Titlul imaginii = prima frază din text (fără emoji), scurtată.
  function headlineFrom(a) {
    const first = strip((a.text || "").split("\n").find((l) => strip(l)) || a.title || "");
    return first.length > 110 ? first.slice(0, 107).replace(/\s+\S*$/, "") + "…" : first;
  }

  function shade(hex, amt) {
    const n = parseInt(hex.replace("#", ""), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return `rgb(${r},${g},${b})`;
  }
  const rgba = (hex, a) => {
    const n = parseInt(hex.replace("#", ""), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  };

  function wrap(ctx, text, maxW) {
    const words = text.split(" ");
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  function fit(ctx, text, maxW, maxH, maxSize, minSize, weight = 800) {
    for (let size = maxSize; size >= minSize; size -= 2) {
      ctx.font = `${weight} ${size}px ${FONT}`;
      const lines = wrap(ctx, text, maxW);
      if (lines.length * size * 1.16 <= maxH) return { size, lines };
    }
    ctx.font = `${weight} ${minSize}px ${FONT}`;
    return { size: minSize, lines: wrap(ctx, text, maxW) };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function loadImg(url) {
    return new Promise((resolve, reject) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Imaginea nu a putut fi încărcată"));
      img.src = url;
    });
  }

  // număr pseudo-aleator stabil, din text
  function seeded(str) {
    let h = 2166136261;
    for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  }

  // model discret de „circuit” (linii cu noduri)
  function circuit(ctx, W, H, color, seedText) {
    const rnd = seeded(seedText || "itc");
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      let x = W * (0.45 + rnd() * 0.6);
      let y = H * rnd();
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 3; s++) {
        if (rnd() < 0.5) x += (rnd() < 0.5 ? -1 : 1) * (60 + rnd() * 140);
        else y += (rnd() < 0.5 ? -1 : 1) * (60 + rnd() * 140);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCover(ctx, img, x, y, w, h) {
    const s = Math.max(w / img.width, h / img.height);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }

  function drawLogo(ctx, logo, company, x, y, onDark) {
    if (logo) {
      const h = 84, w = Math.min(340, (logo.width / logo.height) * h);
      const lh = w / (logo.width / logo.height);
      if (onDark) {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        roundRect(ctx, x - 18, y - 14, w + 36, lh + 28, 18);
        ctx.fill();
      }
      ctx.drawImage(logo, x, y, w, lh);
      return lh + 28;
    }
    ctx.font = `800 46px ${FONT}`;
    ctx.fillStyle = onDark ? "#fff" : "#0f172a";
    ctx.textBaseline = "top";
    ctx.fillText(company.name || "IT&C TECH", x, y);
    return 56;
  }

  function pill(ctx, text, x, y, bg, fg) {
    ctx.font = `700 28px ${FONT}`;
    const t = text.toUpperCase();
    const w = ctx.measureText(t).width + 44;
    ctx.fillStyle = bg;
    roundRect(ctx, x, y, w, 56, 28);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.textBaseline = "middle";
    ctx.fillText(t, x + 22, y + 29);
  }

  function footer(ctx, W, H, company, dark, primary, accent) {
    const fh = 130;
    ctx.fillStyle = dark ? "rgba(0,0,0,0.28)" : primary;
    ctx.fillRect(0, H - fh, W, fh);
    ctx.fillStyle = accent;
    ctx.fillRect(0, H - fh, W, 6);
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = `700 36px ${FONT}`;
    ctx.fillText(company.phone || "", 80, H - fh / 2 + 3);
    ctx.font = `500 32px ${FONT}`;
    const site = company.website || "";
    ctx.fillText(site, W - 80 - ctx.measureText(site).width, H - fh / 2 + 3);
  }

  /**
   * opts: { headline, service, style, format, company, brand, photoUrl, logoUrl }
   * Întoarce un <canvas>.
   */
  async function render(opts) {
    const { headline, service, company, brand } = opts;
    const W = 1080, H = opts.format === "4:5" ? 1350 : 1080;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    const primary = brand.primary || "#1d4ed8";
    const accent = brand.accent || "#06b6d4";
    const [photo, logo] = await Promise.all([loadImg(opts.photoUrl).catch(() => null), loadImg(opts.logoUrl).catch(() => null)]);
    let style = opts.style || "albastru";
    if (style === "foto" && !photo) style = "albastru";
    const dark = style !== "deschis";

    // fundal
    if (style === "foto") {
      drawCover(ctx, photo, 0, 0, W, H);
      const g = ctx.createLinearGradient(0, H * 0.25, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.55, "rgba(0,0,0,0.65)");
      g.addColorStop(1, "rgba(0,0,0,0.88)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      const t = ctx.createLinearGradient(0, 0, 0, 260);
      t.addColorStop(0, "rgba(0,0,0,0.45)");
      t.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = t;
      ctx.fillRect(0, 0, W, 260);
    } else if (style === "deschis") {
      ctx.fillStyle = "#f6f8fc";
      ctx.fillRect(0, 0, W, H);
      circuit(ctx, W, H, rgba(primary, 0.07), headline);
      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, 22, H);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, primary);
      g.addColorStop(1, shade(primary, -0.55));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba(accent, 0.22);
      ctx.beginPath();
      ctx.arc(W - 60, 80, 300, 0, Math.PI * 2);
      ctx.fill();
      circuit(ctx, W, H, "rgba(255,255,255,0.08)", headline);
    }

    // logo + eticheta serviciului
    const top = 70;
    const lh = drawLogo(ctx, logo, company, 80, top, dark);
    const pillY = top + lh + 34;
    if (service) pill(ctx, service, 80, pillY, accent, "#fff");

    // titlu
    const areaTop = pillY + 100;
    const areaBottom = H - 130 - 70;
    const maxH = areaBottom - areaTop;
    const f = fit(ctx, headline || "", W - 160, maxH, 92, 40);
    ctx.fillStyle = dark ? "#fff" : "#0f172a";
    ctx.textBaseline = "top";
    const blockH = f.lines.length * f.size * 1.16;
    let y = style === "foto" ? areaBottom - blockH : areaTop + Math.max(0, (maxH - blockH) / 2.4);
    f.lines.forEach((ln) => {
      ctx.fillText(ln, 80, y);
      y += f.size * 1.16;
    });
    // linie de accent sub titlu
    ctx.fillStyle = accent;
    ctx.fillRect(80, y + 18, 120, 8);

    footer(ctx, W, H, company, dark, primary, accent);
    return c;
  }

  const toBlob = (canvas, q = 0.92) => new Promise((r) => canvas.toBlob(r, "image/jpeg", q));

  // Decupare centrată la un raport lățime/înălțime (ex. 1 sau 0.8)
  async function cropBlob(blob, ratio) {
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImg(url);
      const r = img.width / img.height;
      let sw = img.width, sh = img.height;
      if (r > ratio) sw = img.height * ratio;
      else sh = img.width / ratio;
      const c = document.createElement("canvas");
      c.width = Math.round(sw);
      c.height = Math.round(sh);
      c.getContext("2d").drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, c.width, c.height);
      return await toBlob(c);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Instagram acceptă rapoarte între 4:5 (0.8) și 1.91:1
  async function fitInstagram(blob) {
    const url = URL.createObjectURL(blob);
    const img = await loadImg(url);
    URL.revokeObjectURL(url);
    const r = img.width / img.height;
    if (r < 0.8) return cropBlob(blob, 0.8);
    if (r > 1.91) return cropBlob(blob, 1.91);
    return blob;
  }

  async function ratioOf(blob) {
    const url = URL.createObjectURL(blob);
    const img = await loadImg(url);
    URL.revokeObjectURL(url);
    return img.width / img.height;
  }

  return { render, toBlob, headlineFrom, cropBlob, fitInstagram, ratioOf };
})();
