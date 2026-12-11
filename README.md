# Dashboard ITC

Postări automate pentru IT&C TECH pe Facebook și Instagram. Textul se generează singur, imaginea o încarci tu (sau se creează automat o imagine de brand), iar în ziua programată apeși **Da / Nu**. La „Da”, postarea se publică direct pe pagina de Facebook și pe Instagram.

**Live:** https://leutzu25canal-art.github.io/dashboard-itc/

Totul rulează în browser: fără server și fără costuri.

## Funcții (v0.3)

- **Generator de text:** șabloane IT&C TECH pentru 9 servicii, cu tonuri și lungimi diferite, teme de sezon și fără repetarea frazelor recente. Opțional, texte scrise de Claude AI (necesită cheie API).
- **Planificare automată:** alegi zilele, ora și numărul de săptămâni. Serviciile se rotesc.
- **Imagine de brand automată:** titlu, logo, culori și date de contact, în format 1:1 sau 4:5. Poate pune titlul și peste o poză a ta.
- **Încărcare și decupare imagini:** 1:1 și 4:5, cu verificarea limitelor Instagram (2200 de caractere, 30 de hashtag-uri).
- **Aprobare Da / Nu / Alt text** în ziua programată.
- **Publicare directă pe Facebook (pagină) și Instagram (cont Business)** prin Meta Graph API.
- **Notificări cu butoane Da/Nu** și instalare ca aplicație pe telefon (PWA).
- **Calendar:** muți o postare pe altă zi trăgând-o cu mouse-ul.
- **Cod PIN la intrare, backup export/import** (cu imagini).

## Telefon (FreePBX, fără MicroSIP)

Pagina **Telefon** din dashboard se înregistrează la centrala FreePBX prin WebRTC (biblioteca JsSIP, inclusă în `jssip.min.js`). Poți da și primi apeluri, ai mut, hold, tonuri DTMF, transfer și istoric al apelurilor. Bara de apel apare pe orice pagină a dashboard-ului.

Ce trebuie activat în FreePBX:
1. Certificat valid (Let's Encrypt) pentru adresa centralei
2. Advanced Settings: „Enable the mini-HTTP Server” și „Enable TLS for the mini-HTTP Server” = Yes (port 8089)
3. Extension → Advanced: „Enable WebRTC defaults” = Yes și certificatul de la pasul 1
4. Firewall: 8089/TCP și 10000–20000/UDP

În dashboard: Setări → Telefon → `wss://ADRESA-CENTRALEI:8089/ws`, domeniul, interiorul și parola.

## Statistici

În Postări → „Actualizează statisticile” se aduc aprecierile, comentariile și distribuirile postărilor publicate (Facebook + Instagram). Nu sunt disponibile pe o pagină nepublicată.

## Conectare Facebook și Instagram (o singură dată)

1. Instagram-ul trebuie să fie cont **Business sau Creator** și **legat de pagina de Facebook**.
2. Pe https://developers.facebook.com/apps → **Create app**. Alegi cazurile de utilizare „Manage everything on your Page” și „Manage messaging & content on Instagram”.
3. **App settings → Basic → App domains:** `leutzu25canal-art.github.io`
4. **Facebook Login (for Business) → Settings:** activezi *Login with the JavaScript SDK*. La *Allowed Domains* scrii `https://leutzu25canal-art.github.io`.
5. În dashboard: **Setări → Facebook și Instagram** → lipești **App ID** → **Conectează Facebook** → bifezi pagina și contul de Instagram.

Aplicația Meta poate rămâne în modul de dezvoltare: administratorul aplicației are toate permisiunile pentru paginile proprii.

## Structură

```
index.html            interfața
style.css             stiluri
app.js                logica interfeței
storage.js            date: postări, setări, imagini (localStorage + IndexedDB)
generator.js          texte: șabloane + Claude API
brand.js              imagini de brand (canvas)
meta.js               publicare Facebook + Instagram (Graph API) + statistici
phone.js              telefon WebRTC pentru FreePBX
jssip.min.js          biblioteca SIP (JsSIP 3.14.2, licență MIT)
sw.js                 offline + notificări
manifest.webmanifest  instalare pe telefon
icon-192.png, icon-512.png
```

La fiecare modificare crește `?v=` în `index.html` și `CACHE` în `sw.js`, ca toți utilizatorii să primească versiunea nouă.

## Limitări (fără server)

- Datele stau în browserul folosit. Fă backup din Setări.
- Notificarea Da/Nu apare doar dacă dashboard-ul e deschis sau rulează în fundal.
- Trebuie să fii logat pe Facebook în browserul din care aprobi.

## Pașii următori (cu server gratuit, Cloudflare Workers)

Sincronizare între dispozitive, notificări pe telefon cu aplicația închisă, login real.
