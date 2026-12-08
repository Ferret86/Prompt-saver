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

## Starten

Keine Installation nötig, nur ein lokaler Webserver (ES-Module laufen nicht über `file://`):

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

Oder kostenlos hosten über GitHub Pages / Netlify / Cloudflare Pages (einfach den Ordner deployen).

## Wo liegen die Daten?

Aktuell **lokal im Browser** (IndexedDB). Das heißt:
- privat: nichts verlässt deinen Rechner, funktioniert offline, kostet nichts
- die Daten sind aber an **diesen Browser auf diesem Gerät** gebunden → regelmäßig über ⋯ → „Alles exportieren“ sichern

Für Sync zwischen mehreren Geräten ist der nächste Schritt ein Backend (z. B. Supabase: Postgres für die Prompts + Storage für die Bilder). Die Verkleinerung bleibt dabei im Browser, es wird also nur die kleine Datei hochgeladen.

## Aufbau

```
index.html      Oberfläche
style.css       Styles
js/app.js       Galerie, Kopieren, Suche, Upload, Dialoge
js/image.js     Verkleinern (Canvas → WebP/JPEG)
js/db.js        IndexedDB-Speicher
```
