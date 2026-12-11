# Dashboard ITC

Dashboard web pentru gestionarea și programarea articolelor, ca să nu mai fie postate manual pe fiecare canal.

## Ce face (versiunea 0.1 — doar interfața)

- **Prezentare generală** — totaluri pe status, următoarele publicări, activitate recentă
- **Articole** — creare, editare, duplicare, ștergere, căutare și filtrare după status
- **Programări** — calendar lunar cu articolele programate/publicate
- **Setări** — canale de publicare (Website, Facebook, LinkedIn…), export/import JSON

Datele se salvează momentan în browser (`localStorage`). Publicarea reală pe canale va fi făcută de backend, în etapa următoare.

## Structură

```
index.html    # interfața
style.css     # stiluri
storage.js    # stratul de date (aici se va conecta API-ul)
app.js        # logica interfeței
```

## Rulare locală

Nu necesită instalare. Deschide `index.html` în browser sau pornește un server simplu:

```bash
python3 -m http.server 8000
# apoi deschide http://localhost:8000
```

## Hosting

Fiind un site static, poate fi publicat direct pe **GitHub Pages** (Settings → Pages → Branch: `main` / root), Netlify, Vercel sau orice hosting obișnuit.

## Pașii următori

1. Backend + bază de date (articolele salvate pe server, nu în browser)
2. Autentificare (login pentru dashboard)
3. Integrări cu canalele (API WordPress / Facebook / LinkedIn) și publicare automată la ora programată
