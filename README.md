<p align="center"><img src="docs/assets/banner.svg" width="100%" alt="pdf-signer: Drop a PDF, pick who signs, get it back signed"></p>

pdf-signer puts a person's signature image in the right place of a PDF. You pick who signs and drop the file: it finds that person's name, stamps the signature above it and downloads the signed copy. It is a static page plus a small Android app, with no server, so the PDF never leaves the device. The interface is in Spanish, under the name **Firmador**.

> **Status:** in use since December 2026.

Live site: **https://fozzy3.github.io/pdf-signer/** (the signatures are encrypted; it opens with a password)

<p align="center"><img src="docs/assets/screenshot.png" width="100%" alt="Firmador on a computer, with the signature being adjusted from its corners, and on a phone, with the PDF already signed. The person, the signature and the document are made up."></p>

> [!NOTE]
> It stamps an image. It is not a certified digital signature, and it warns you when a PDF already has one, because stamping would invalidate it.

## What it does

- Finds the signer's name in the PDF text in any order, with or without accents, and places the signature above it, in the "Firma" column of a table or on a `Firma:____` line.
- Signs on its own only when there is a single clear, blank spot. When in doubt it shows the page and waits: you drag the signature and resize it from its corners.
- Asks before signing when the printed name is not exactly the saved one, and places nothing when the name is not there.
- Checks every signed PDF against the original before handing it over.
- Takes several PDFs at once.
- On Android, it appears under "Open with" and sends the signed PDF to WhatsApp.

```mermaid
flowchart LR
  P[PDF + signer] --> R[pdf.js reads text and positions]
  R --> D{One clear, blank spot?}
  D -->|yes| S[pdf-lib stamps the signature]
  D -->|in doubt| V[You adjust it on the page]
  V --> S
  S --> C[Compare with the original]
  C --> O[Download, or WhatsApp on Android]
```

It reads text PDFs only. On a scanned PDF you place the signature by hand.

## Stack

JavaScript (ES modules, no build step) · pdf.js · @cantoo/pdf-lib · Web Crypto · Java (Android WebView, no Gradle) · GitHub Actions · GitHub Pages

## Run it

Needs Node 22 or later for the tests and the encryption script.

```bash
python3 -m http.server 8123 --bind 127.0.0.1 -d public   # then open http://127.0.0.1:8123
node --test
node corpus.js "Full Name" <folder>                      # what it would decide on real PDFs
```

Every push to `main` deploys `public/` to GitHub Pages. The deployment stops if the repo holds an unencrypted signature or a PDF.

### Signatures and password

1. Save each image in `firmas/` with the person's full name: `Ana Lucía Peña Ruiz.png`. Git ignores that folder.
2. Run `node cifrar.mjs` and type the password. It writes the encrypted signatures to `public/firmas.js`.
3. To change the password, run `CAMBIAR=1 node cifrar.mjs`.

The signatures are encrypted with AES-GCM, using a key derived from the password with PBKDF2-SHA256 (600,000 iterations). The encrypted file is public, so anyone can download it and try passwords: use four or five random words. Changing the password does not protect the versions already in the git history.

Signatures added from the page itself stay in that browser, unencrypted.

### Android app

Download: **[firmador.apk](https://github.com/Fozzy3/pdf-signer/releases/latest/download/firmador.apk)**. It does not update itself: download it again and install it over the old one, which keeps the saved password. The page installed from Chrome ("Firmador web") is not this app and does not appear under "Open with".

```bash
android/construir.sh   # writes android/firmador.apk
gh release create v<date> android/firmador.apk
```

It needs Java and the Android SDK with `build-tools;36.1.0` and `platforms;android-36`. The app runs on Android 10 or later and does not ask for internet permission. It carries a copy of the page, so build and install it again when the signatures or the page change.

The first build creates `android/llave.jks`, the key that signs the app. Keep a copy: without it, an installed app has to be uninstalled before a new version goes in.

## Structure

```
public/                the page, the only folder that is published
  app.js               screen, reading, stamping and checking
  detectar.js          decides where the signature goes
  caja.js              moving and resizing the signature
  cifrado.js           encryption and decryption
  firmas.js            encrypted signatures, written by cifrar.mjs
  vendor/              pdf.js and pdf-lib, with their licenses
android/               Android app: one Java file around public/
cifrar.mjs             encrypts firmas/ into public/firmas.js
corpus.js              runs the detector over a folder of PDFs
*.test.js              tests
docs/assets/           images for this README
```

## Credits

Carlos Mora ([@Fozzy3](https://github.com/Fozzy3)). It uses [pdf.js](https://github.com/mozilla/pdf.js) and [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib).
