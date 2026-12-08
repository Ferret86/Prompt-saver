# Prompt Saver

Eine kleine Web-App, um KI-generierte Bilder zusammen mit ihren Prompts zu sammeln, zu durchsuchen und wiederzufinden – als Ersatz für eine endlose Google-Sheets-Tabelle.

## Funktionen

- **Galerie aus Kacheln** – einfach durchscrollen
- **Klick auf eine Kachel kopiert den Prompt** sofort in die Zwischenablage
- ✎-Symbol in der Kachel-Ecke: Prompt bearbeiten, Bild groß ansehen, herunterladen oder löschen
- **Bilder hinzufügen** per Button, Drag & Drop oder <kbd>Strg</kbd>+<kbd>V</kbd>, auch mehrere auf einmal:
  ein gemeinsamer Prompt für alle (z. B. alle Varianten eines Seedream-Durchlaufs), pro Bild optional ein eigener
- **Automatische Verkleinerung beim Upload**, direkt im Browser, bevor gespeichert wird:
  - längste Kante standardmäßig 1600 px, WebP mit Qualität 0.85 (einstellbar)
  - zusätzlich ein kleines Vorschaubild, damit die Galerie schnell bleibt
- **Suche** in den Prompts
- **Export/Import** als JSON-Sicherung (inkl. Bilder)

## Online-Einrichtung (kostenlos, privat)

Die App selbst ist nur eine Webseite (kostenlos über GitHub Pages). Bilder und Prompts liegen bei **Supabase** (kostenloser Tarif) –
in einem **privaten** Speicher, auf den nur dein Login Zugriff hat.

### 1. Supabase-Projekt anlegen
1. Auf [supabase.com](https://supabase.com) kostenlos registrieren → **New project**
   (Region z. B. *Central EU (Frankfurt)*, Datenbank-Passwort notieren).
2. Links **SQL Editor** → Inhalt von [`supabase/setup.sql`](supabase/setup.sql) einfügen → **Run**.
   Das legt die Tabelle und den privaten Bild-Speicher samt Zugriffsregeln an.

### 2. Nur dich zulassen
1. **Authentication → Sign In / Providers** → *Allow new users to sign up* **ausschalten**.
   So kann sich niemand sonst ein Konto anlegen.
2. **Authentication → Users → Add user → Create new user** → deine E-Mail + ein Passwort,
   *Auto Confirm User* anhaken.

### 3. App mit Supabase verbinden
**Project Settings → API Keys** (bzw. **Data API**): *Project URL* und den *anon*/*publishable* Key in
[`config.js`](config.js) eintragen. Beides darf öffentlich sein – ohne Login gibt die Datenbank nichts heraus.
Den *service_role*/*secret* Key **niemals** eintragen.

### 4. Online stellen (GitHub Pages)
Repo → **Settings → Pages** → *Deploy from a branch* → Branch `main`, Ordner `/ (root)` → Save.
Nach ~1 Minute läuft die App unter `https://<benutzername>.github.io/Prompt-saver/`.

### Wer kann was sehen?
| | öffentlich? |
|---|---|
| Programmcode (dieses Repo) | ja – enthält aber keine Bilder/Prompts |
| Bilder & Prompts | **nein** – nur nach Login mit deinem Konto; Bilder nur über zeitlich begrenzte Links (24 h) |

### Grenzen des kostenlosen Supabase-Tarifs
- **1 GB Bildspeicher** → bei 1600 px WebP etwa **3 000–5 000 Bilder**
  (mit 1280 px in den Einstellungen deutlich mehr)
- Ein Projekt wird nach **7 Tagen ohne Nutzung pausiert**. Die Daten bleiben erhalten;
  im Supabase-Dashboard auf *Restore project* klicken, dann geht es weiter.
- Regelmäßig über ⋯ → *Alles exportieren* eine Sicherung ziehen schadet nie.

## Starten

Keine Installation nötig, nur ein lokaler Webserver (ES-Module laufen nicht über `file://`):

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

Oder kostenlos hosten über GitHub Pages / Netlify / Cloudflare Pages (einfach den Ordner deployen).

## Wo liegen die Daten?

Ist `config.js` ausgefüllt: online bei Supabase (siehe oben).
Ist `config.js` leer: **nur lokal im Browser** (IndexedDB). Das heißt:
- privat: nichts verlässt deinen Rechner, funktioniert offline, kostet nichts
- die Daten sind aber an **diesen Browser auf diesem Gerät** gebunden → regelmäßig über ⋯ → „Alles exportieren“ sichern

## Aufbau

```
index.html      Oberfläche
style.css       Styles
js/app.js       Galerie, Kopieren, Suche, Upload, Dialoge
js/image.js     Verkleinern (Canvas → WebP/JPEG)
js/store.js     Speicher: lokal oder Supabase
js/db.js        IndexedDB (lokaler Modus)
config.js       Supabase-Zugangsdaten (leer = lokal)
supabase/       SQL zum Einrichten von Supabase
vendor/         supabase-js (gebündelt, kein CDN nötig)
```
