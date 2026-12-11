/**
 * Generator de postări pentru IT&C TECH.
 *
 * Două motoare:
 *  - "local":  șabloane scrise pentru fiecare serviciu (merge fără internet și fără cost)
 *  - "claude": text generat de Claude prin API (necesită cheie API în Setări)
 */
const Generator = (() => {
  // ---------- Șabloane pe servicii ----------
  const SERVICES = {
    "mentenanta it": {
      hooks: [
        "Un calculator care se blochează exact înainte de o ofertă importantă nu e ghinion, e lipsă de mentenanță.",
        "Cât vă costă o zi în care echipa nu poate lucra din cauza unei probleme IT?",
        "Cele mai multe probleme IT pot fi prevenite înainte să apară.",
      ],
      points: [
        "Prin mentenanța proactivă monitorizăm echipamentele și rezolvăm problemele înainte să vă afecteze activitatea.",
        "Actualizările, verificarea backup-urilor și controlul securității se fac regulat, fără să vă mai gândiți la ele.",
        "Când apare totuși o problemă, intervenim rapid, de la distanță sau la sediul dumneavoastră.",
      ],
      bullets: ["monitorizare și actualizări regulate", "intervenție rapidă la incidente", "costuri lunare predictibile"],
      tags: ["mentenantait", "suportit", "itpentrufirme"],
    },
    "externalizare it": {
      hooks: [
        "Nu orice firmă are nevoie de un departament IT propriu. Are nevoie de un IT care funcționează.",
        "Un specialist IT angajat costă mult și rareori acoperă singur toate nevoile firmei.",
        "Ce-ar fi dacă ați avea o echipă IT completă, fără să angajați pe nimeni?",
      ],
      points: [
        "Prin externalizarea IT primiți o echipă întreagă de specialiști, la costul unui abonament lunar.",
        "Ne ocupăm de rețea, servere, stații de lucru și conturi, iar voi vă concentrați pe afacere.",
        "Aveți un singur punct de contact pentru orice problemă IT.",
      ],
      bullets: ["echipă completă de specialiști", "fără costuri de recrutare", "servicii adaptate mărimii firmei"],
      tags: ["externalizareit", "outsourcingit", "itmanagement"],
    },
    "audit it": {
      hooks: [
        "Știți exact în ce stare este infrastructura IT a firmei voastre?",
        "Backup-urile funcționează? Licențele sunt la zi? Un audit IT răspunde la aceste întrebări.",
        "Problemele IT ascunse ies la suprafață exact când vă permiteți cel mai puțin.",
      ],
      points: [
        "Auditul IT analizează echipamentele, rețeaua, securitatea și backup-urile firmei.",
        "Primiți un raport clar, cu riscurile găsite și recomandări ordonate pe priorități.",
        "Auditul este gratuit și nu vă obligă la nimic.",
      ],
      bullets: ["analiza completă a infrastructurii", "raport cu riscuri și priorități", "fără costuri și fără obligații"],
      tags: ["auditit", "auditgratuit", "securitateit"],
      cta: "Programați acum auditul IT gratuit: {phone}.",
    },
    "microsoft 365": {
      hooks: [
        "Email profesional, documente partajate și videoconferințe, toate într-un singur loc.",
        "Echipa voastră încă își trimite fișiere pe email ca să lucreze împreună?",
        "Lucrați de oriunde, cu aceleași documente, actualizate în timp real.",
      ],
      points: [
        "Implementăm Microsoft 365 de la zero sau migrăm datele din sistemul pe care îl folosiți acum.",
        "Configurăm conturile, licențele, OneDrive, SharePoint și Teams, adaptat modului vostru de lucru.",
        "Administrăm platforma și după implementare, inclusiv securitatea conturilor.",
      ],
      bullets: ["migrare fără pierderi de date", "configurare Teams, OneDrive și SharePoint", "administrare și suport continuu"],
      tags: ["microsoft365", "office365", "teams"],
    },
    "dezvoltare web": {
      hooks: [
        "Site-ul firmei este adesea primul contact al unui client cu voi.",
        "Un site lent sau nesecurizat pierde clienți în fiecare zi.",
        "Când a fost actualizat ultima dată site-ul firmei voastre?",
      ],
      points: [
        "Realizăm site-uri de prezentare rapide, adaptate pentru telefon și ușor de actualizat.",
        "Oferim hosting și administrare, cu actualizări, backup și certificat SSL incluse.",
        "Voi vă ocupați de afacere, noi ne ocupăm ca site-ul să fie mereu online.",
      ],
      bullets: ["design adaptat pentru mobil", "hosting cu backup și SSL", "administrare și actualizări"],
      tags: ["webdesign", "hosting", "siteprezentare"],
    },
    "cablare structurata": {
      hooks: [
        "O rețea bună începe cu o cablare făcută corect.",
        "Vă mutați într-un birou nou? Rețeaua trebuie gândită de la început.",
        "Cablurile încurcate din spatele biroului nu sunt doar o problemă estetică.",
      ],
      points: [
        "Proiectăm și realizăm cablarea structurată pentru birouri, conform standardelor.",
        "Organizăm rack-ul, etichetăm fiecare cablu și testăm fiecare punct de rețea.",
        "O cablare ordonată înseamnă intervenții mai rapide și mai puține căderi de rețea.",
      ],
      bullets: ["proiectare și execuție la standarde", "rack organizat și cabluri etichetate", "testarea fiecărui punct de rețea"],
      tags: ["cablarestructurata", "retelistica", "retea"],
    },
    "e-factura": {
      hooks: [
        "e-Factura este obligatorie, dar configurarea ei nu trebuie să vă dea bătăi de cap.",
        "Facturile trimise în SPV vă consumă timp în fiecare lună?",
        "Erori la trimiterea în e-Factura? De cele mai multe ori, cauza e tehnică.",
      ],
      points: [
        "Vă ajutăm să configurați accesul în SPV și conectarea programului de facturare la e-Factura.",
        "Verificăm că facturile ajung corect și vă arătăm cum urmăriți starea lor.",
        "Rezolvăm problemele tehnice legate de certificate digitale și token-uri.",
      ],
      bullets: ["configurare SPV și e-Factura", "integrare cu programul de facturare", "suport pentru certificate digitale"],
      tags: ["efactura", "anaf", "spv"],
    },
    "securitate it": {
      hooks: [
        "Un singur email deschis greșit poate bloca toată firma.",
        "Atacurile informatice nu vizează doar companiile mari.",
        "Parola „1234” și lipsa autentificării în doi pași sunt o invitație pentru atacatori.",
      ],
      points: [
        "Protejăm stațiile, serverele și conturile cu soluții de securitate gestionate centralizat.",
        "Configurăm autentificarea în doi pași și accesul securizat pentru lucrul de acasă.",
        "Instruim echipa să recunoască emailurile de tip phishing.",
      ],
      bullets: ["antivirus și firewall gestionate", "acces securizat de la distanță", "instruire anti-phishing"],
      tags: ["securitateit", "securitatecibernetica", "phishing"],
    },
    "cloud si backup": {
      hooks: [
        "Ce s-ar întâmpla dacă mâine ați pierde toate datele firmei?",
        "Un backup care nu a fost testat nu este un backup.",
        "Un hard disk defect, un atac ransomware sau o greșeală umană. Datele voastre sunt pregătite?",
      ],
      points: [
        "Configurăm backup automat, local și în cloud, pentru datele importante.",
        "Testăm periodic restaurarea, ca să fim siguri că datele pot fi recuperate.",
        "Administrăm serverele fizice și virtuale, cu monitorizare permanentă.",
      ],
      bullets: ["backup automat local și în cloud", "teste periodice de restaurare", "administrare servere și monitorizare"],
      tags: ["backup", "cloud", "servere"],
    },
  };

  const GENERIC = {
    hooks: [
      "IT-ul firmei ar trebui să vă ajute, nu să vă încurce.",
      "Tehnologia potrivită face diferența între o zi productivă și una pierdută.",
    ],
    points: [
      "Echipa noastră analizează nevoile firmei și propune soluția potrivită, fără complicații inutile.",
      "Ne ocupăm de implementare și de suport, ca voi să vă puteți concentra pe afacere.",
      "Lucrăm cu firme de toate dimensiunile, din București și din toată țara.",
    ],
    bullets: ["analiză gratuită a nevoilor", "implementare la cheie", "suport continuu"],
    tags: ["serviciiit", "itpentrufirme"],
  };

  const CTAS = [
    "Sunați-ne la {phone} sau scrieți-ne la {email}.",
    "Cereți o ofertă: {phone} | {email}",
    "Detalii pe {website} sau la {phone}.",
  ];
  const SIGNATURES = [
    "{name}, peste 16 ani de experiență în IT pentru firme.",
    "{name}, partenerul IT al afacerii tale.",
  ];
  const BASE_TAGS = ["itctech", "it", "bucuresti"];

  // ---------- Utilitare ----------
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => arr.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const norm = (s) =>
    String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim();

  function findTemplate(serviceName) {
    const n = norm(serviceName);
    for (const key of Object.keys(SERVICES)) {
      if (n.includes(key) || key.split(" ").every((w) => n.includes(w))) return SERVICES[key];
    }
    if (n.includes("office") || n.includes("365")) return SERVICES["microsoft 365"];
    if (n.includes("web") || n.includes("site") || n.includes("hosting")) return SERVICES["dezvoltare web"];
    if (n.includes("backup") || n.includes("cloud") || n.includes("server")) return SERVICES["cloud si backup"];
    if (n.includes("securit")) return SERVICES["securitate it"];
    if (n.includes("factura")) return SERVICES["e-factura"];
    if (n.includes("cablare") || n.includes("retea")) return SERVICES["cablare structurata"];
    if (n.includes("audit")) return SERVICES["audit it"];
    if (n.includes("outsourc") || n.includes("externaliz")) return SERVICES["externalizare it"];
    if (n.includes("mentenan")) return SERVICES["mentenanta it"];
    return GENERIC;
  }

  function fill(str, company) {
    return str
      .replace(/{name}/g, company.name || "")
      .replace(/{phone}/g, company.phone || "")
      .replace(/{email}/g, company.email || "")
      .replace(/{website}/g, company.website || "");
  }

  // ---------- Motor local ----------
  function generateLocal({ service, platform, tone, length }, company) {
    const t = findTemplate(service);
    const emoji = tone === "prietenos";
    const nPoints = length === "scurt" ? 1 : length === "mediu" ? 2 : 3;
    const lines = [];

    let hook = pick(t.hooks);
    if (tone === "educativ") hook = "💡 " + hook;
    else if (emoji) hook = pick(["👉 ", "⚡ ", "🔧 "]) + hook;
    lines.push(hook, "");

    shuffle(t.points).slice(0, nPoints).forEach((p) => lines.push(p));

    if (length !== "scurt") {
      lines.push("", `Ce primiți de la ${company.name}:`);
      t.bullets.forEach((b) => lines.push((emoji ? "✅ " : "• ") + b));
    }

    lines.push("", fill(t.cta || pick(CTAS), company));
    if (length === "lung") lines.push(fill(pick(SIGNATURES), company));

    const tagCount = platform === "instagram" ? 99 : 4;
    const hashtags = [...new Set([...t.tags, ...BASE_TAGS, "serviciiit", "itpentrufirme"])].slice(0, tagCount).map((x) => "#" + x);

    return {
      title: `${service}: ${hook.replace(/^[^\p{L}]+/u, "").slice(0, 60)}${hook.length > 60 ? "…" : ""}`,
      text: lines.join("\n").trim(),
      hashtags: hashtags.join(" "),
    };
  }

  // ---------- Motor Claude ----------
  async function generateClaude(opts, company, ai) {
    if (!ai.apiKey) throw new Error("Lipsește cheia API Claude. Adaug-o în Setări → Generare AI.");
    const lengthHint = { scurt: "40-70 de cuvinte", mediu: "80-130 de cuvinte", lung: "150-220 de cuvinte" }[opts.length];
    const toneHint = {
      profesional: "profesional și liniștitor, fără emoji",
      prietenos: "prietenos și direct, cu câteva emoji potrivite",
      educativ: "educativ, ca un sfat util, cu cel mult 2 emoji",
    }[opts.tone];
    const platformHint =
      opts.platform === "instagram"
        ? "Instagram: text aerisit, 8-12 hashtag-uri relevante în română."
        : opts.platform === "facebook"
        ? "Facebook: poate include linkul site-ului, 3-5 hashtag-uri."
        : "Facebook și Instagram: text aerisit, 5-8 hashtag-uri.";

    const system = `Ești copywriter pentru ${company.name}, o firmă de servicii IT pentru companii din București, cu peste 16 ani de experiență.
Site: ${company.website}. Telefon: ${company.phone}. Email: ${company.email}.
Servicii: ${(company.services || []).join(", ")}.
Scrii postări de social media în limba română, cu diacritice corecte. Nu inventezi prețuri, promoții, cifre sau clienți.
Răspunzi DOAR cu JSON valid, fără alt text: {"title": "...", "text": "...", "hashtags": "#a #b"}.
"title" este un titlu intern scurt (max 70 caractere). "text" este postarea fără hashtag-uri, cu un îndemn final la contact.`;
    const user = `Scrie o postare despre serviciul: ${opts.service}.
Ton: ${toneHint}. Lungime: ${lengthHint}. Platformă: ${platformHint}
${opts.extra ? "Indicații suplimentare: " + opts.extra : ""}
Variază unghiul de abordare (o problemă concretă a clientului, un sfat, un beneficiu, o întrebare).`;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": ai.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: ai.model || "claude-sonnet-5-5",
        max_tokens: 1024,
        system,
        messages: [{ role: "user", content: user }],
      }),
    });
    if (!res.ok) {
      let msg = `Eroare API (${res.status})`;
      try {
        const err = await res.json();
        if (err.error && err.error.message) msg += ": " + err.error.message;
      } catch {}
      throw new Error(msg);
    }
    const data = await res.json();
    const raw = (data.content || []).map((c) => c.text || "").join("").trim();
    const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
    let out;
    try {
      out = JSON.parse(json);
    } catch {
      throw new Error("Răspunsul AI nu a putut fi citit. Încearcă din nou.");
    }
    return { title: out.title || opts.service, text: out.text || "", hashtags: out.hashtags || "" };
  }

  async function generate(opts, settings) {
    const company = { ...settings.company, services: settings.services };
    if (opts.engine === "claude") return generateClaude(opts, company, settings.ai);
    return generateLocal(opts, company);
  }

  return { generate };
})();
