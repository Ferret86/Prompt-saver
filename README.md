# Prompt Saver

Bilder mit ihren Prompts sammeln und schnell wiederfinden, als Ersatz für die endlose Google-Sheets-Liste.
Läuft komplett in deinem Google-Konto: **kostenlos, privat, ohne zusätzliche Anmeldung**.

- Prompts stehen in einem **Google Sheet** (eine Zeile pro Bild, weiterhin direkt bearbeitbar)
- Bilder liegen verkleinert in deinem **Google Drive** (Ordner „Prompt Saver Bilder“)
- Dazu eine Web-App als **Kachel-Galerie**: **Klick auf ein Bild kopiert den Prompt**

## Funktionen

- Kacheln zum Durchscrollen; Klick = Prompt kopiert
- ✎ in der Kachel-Ecke: Prompt ändern, Bild groß ansehen, in Drive öffnen, löschen
- Bilder hinzufügen per Button, Drag & Drop oder <kbd>Strg</kbd>+<kbd>V</kbd>, auch mehrere auf einmal
  (ein gemeinsamer Prompt für alle, pro Bild optional ein eigener)
- **Automatische Verkleinerung im Browser vor dem Hochladen**: längste Kante 1600 px, WebP (einstellbar).
  Aus einem 5–20 MB Original werden meist 150–400 KB.
- Suche in den Prompts
- Vorschaubilder werden im Browser zwischengespeichert, deshalb ist die Galerie nach dem ersten Laden schnell

## Wer kann was sehen?

Die Web-App läuft mit **„Zugriff: Nur ich selbst“**. Nur wer mit *deinem* Google-Konto angemeldet ist, kann sie öffnen.
Sheet und Drive-Ordner sind nicht freigegeben. Dieses GitHub-Repo enthält nur den Programmcode, keine Bilder und keine Prompts.

---

## Einrichtung (ca. 5 Minuten, einmalig)

### 1. Sheet und Skript anlegen
1. Neues Google Sheet anlegen (z. B. über [sheets.new](https://sheets.new)) und „Prompt Saver“ nennen.
2. Im Sheet: **Erweiterungen → Apps Script**. Ein neuer Tab mit dem Skript-Editor öffnet sich.
3. Links steht die Datei **`Code.gs`**. Ihren Inhalt komplett löschen und den Inhalt von
   [`apps-script/Code.gs`](apps-script/Code.gs) einfügen.
4. Links neben „Dateien“ auf **＋ → HTML** klicken und die Datei **`Index`** nennen (ohne „.html“).
   Ihren Inhalt löschen und den Inhalt von [`apps-script/Index.html`](apps-script/Index.html) einfügen.
5. Oben auf **💾 Speichern** klicken.

> Tipp: Auf GitHub die Datei öffnen und oben rechts auf das **Kopieren-Symbol** („Copy raw file“) klicken.

### 2. Einmal „einrichten“ ausführen
1. Oben in der Funktionsauswahl **`einrichten`** auswählen und **▶ Ausführen** klicken.
2. Google fragt nach Berechtigungen: **Berechtigungen prüfen** → dein Konto wählen.
3. Es erscheint „Google hat diese App nicht überprüft“. Das ist bei eigenen Skripten normal.
   → **Erweitert** → **Zu „Prompt Saver“ wechseln (unsicher)** → **Zulassen**.
4. Unten im Protokoll steht „Fertig!“. Im Sheet gibt es jetzt das Blatt **„Prompts“**, in Drive den Ordner **„Prompt Saver Bilder“**.

### 3. Als Web-App bereitstellen
1. Oben rechts **Bereitstellen → Neue Bereitstellung**.
2. Beim Zahnrad ⚙ neben „Typ auswählen“ **Web-App** wählen.
3. Einstellen:
   - **Ausführen als:** Ich
   - **Zugriff:** **Nur ich selbst**
4. **Bereitstellen** → die angezeigte **Web-App-URL** kopieren (endet auf `/exec`).
5. Die URL als **Lesezeichen** speichern. Auf dem Handy die URL im Browser öffnen →
   Teilen-Menü → **„Zum Home-Bildschirm“**, dann ist sie wie eine App erreichbar.

Fertig. 🎉

---

## Gut zu wissen

- **Prompts direkt im Sheet ändern** geht. In der App danach ⋯ → **Neu laden**.
- **Löschen** am besten in der App (✎ → Löschen), dann werden auch die Bilddateien in den Papierkorb verschoben.
  Wer nur die Zeile im Sheet löscht, lässt die Bilder in Drive liegen.
- Das Blatt **„Prompts“** und die Spaltenreihenfolge bitte nicht umbenennen bzw. umsortieren.
  Die Spalten „Bild-ID“ und „Vorschau-ID“ sind absichtlich ausgeblendet.
- **Speicher:** Es zählt dein normaler Google-Speicher (15 GB kostenlos). Bei ~300 KB pro Bild sind das Zehntausende Bilder.
- **Updates einspielen:** neuen Code in `Code.gs` / `Index` einfügen, speichern, dann
  **Bereitstellen → Bereitstellungen verwalten → ✎ Bearbeiten → Version: Neue Version → Bereitstellen**.
  Die URL bleibt gleich.
- Oben in der App blendet Google den Hinweis „Diese Anwendung wurde von einem Google Apps Script-Nutzer erstellt“ ein.
  Das ist normal und lässt sich nicht abschalten.

## Aufbau

```
apps-script/Code.gs      Server-Teil: Sheet + Drive lesen/schreiben
apps-script/Index.html   Oberfläche: Galerie, Kopieren, Suche, Upload mit Verkleinerung
```
