# Prompt Saver

Eine kleine Web-App, um KI-generierte Bilder zusammen mit ihren Prompts zu sammeln, zu durchsuchen und wiederzufinden – als Ersatz für eine endlose Google-Sheets-Tabelle.

## Funktionen

- **Bilder hinzufügen** per Button, Drag & Drop oder <kbd>Strg</kbd>+<kbd>V</kbd> (mehrere gleichzeitig)
- **Automatische Verkleinerung beim Upload** – direkt im Browser, bevor gespeichert wird:
  - längste Kante standardmäßig 1600 px, WebP mit Qualität 0.85 (einstellbar)
  - zusätzlich ein 400-px-Vorschaubild für die schnelle Galerie
  - typisch: 5–20 MB PNG → 150–400 KB
- **Prompt wird automatisch ausgelesen**, wenn er in der PNG steckt (Automatic1111/Forge, ComfyUI, NovelAI)
- **Volltextsuche** über Prompt, negativen Prompt, Modell, Tags und Notizen
- **Tags** als Filter-Chips, Modell-Feld mit Autovervollständigung
- Detailansicht mit **„Prompt kopieren“**, Bearbeiten, Herunterladen, Löschen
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
- funktioniert offline, kostet nichts, nichts verlässt deinen Rechner
- die Daten sind aber an **diesen Browser auf diesem Gerät** gebunden → regelmäßig über ⋯ → „Alles exportieren“ sichern

Für Sync zwischen mehreren Geräten ist der nächste Schritt ein Backend (z. B. Supabase: Postgres für die Prompts + Storage für die Bilder). Die Verkleinerung bleibt dabei im Browser, es wird also nur die kleine Datei hochgeladen.

## Aufbau

```
index.html      Oberfläche
style.css       Styles
js/app.js       UI-Logik (Galerie, Suche, Upload, Dialoge)
js/image.js     Verkleinern (Canvas → WebP/JPEG) + PNG-Metadaten lesen
js/db.js        IndexedDB-Speicher
```
