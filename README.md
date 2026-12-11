# Dashboard ITC

Dashboard pentru postările IT&C TECH pe Facebook și Instagram: textul se generează automat, imaginea o încarci tu, iar în ziua programată aprobi cu **Da / Nu**.

**Live:** https://leutzu25canal-art.github.io/dashboard-itc/

## Ce face (v0.2)

- **Generator:** scrie automat textul postării pentru un serviciu IT&C TECH (mentenanță, audit gratuit, Microsoft 365, e-Factura, securitate etc.). Poți alege tonul, lungimea și platforma.
  - *Șabloane IT&C TECH:* gratuit, instant, fără internet
  - *Claude AI:* texte mai variate; necesită o cheie API în Setări
- **Încărcare imagine:** tragi imaginea sau o alegi. Se micșorează automat și se salvează în browser.
- **Planificare automată:** alegi zilele, ora și numărul de săptămâni, iar postările se generează și se programează prin rotație pe servicii.
- **Aprobare Da/Nu:** în ziua programată, postarea apare în *De aprobat azi*.
  - **Da:** devine publicată și primești textul de copiat și imaginea de descărcat
  - **Nu:** postarea e respinsă
  - **Alt text:** se generează alt text
- **Previzualizare** în stil Facebook/Instagram, **calendar**, **backup** (export/import cu imagini).

Datele se păstrează în browser (localStorage + IndexedDB). Exportă periodic un backup din Setări.

## Structură

```
index.html     # interfața
style.css      # stiluri
storage.js     # date: postări, setări, imagini (aici se va conecta backend-ul)
generator.js   # generatorul de texte (șabloane + Claude API)
app.js         # logica interfeței
```

## Rulare locală

```bash
python3 -m http.server 8000   # apoi http://localhost:8000
```

## Pașii următori

1. Backend (de exemplu Cloudflare Workers) cu programare automată și bază de date
2. Login pentru dashboard
3. Publicare automată pe Facebook și Instagram prin Meta Graph API, după ce apeși Da
4. Notificare de aprobare pe telefon (Telegram sau email)
