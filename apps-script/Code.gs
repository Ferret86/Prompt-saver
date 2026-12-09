/**
 * Prompt Saver – Google Apps Script (Server-Teil)
 *
 * Prompts stehen im Google Sheet (Tabellenblatt "Prompts"),
 * die verkleinerten Bilder in deinem Google Drive (Ordner "Prompt Saver Bilder").
 * Die Web-App ist nur für dich zugänglich ("Ausführen als: Ich", "Zugriff: Nur ich").
 */

const SHEET_NAME = 'Prompts';
const FOLDER_NAME = 'Prompt Saver Bilder';
const THUMB_FOLDER_NAME = 'Vorschau';
const HEADERS = ['ID', 'Datum', 'Prompt', 'Bild', 'Bild-ID', 'Vorschau-ID', 'Breite', 'Höhe', 'Größe (KB)', 'Original (KB)', 'Dateiname'];
const COL = { id: 1, date: 2, prompt: 3, link: 4, imageId: 5, thumbId: 6, width: 7, height: 8, size: 9, orig: 10, name: 11 };

/** Einmal im Editor ausführen: legt Tabellenblatt + Drive-Ordner an und fragt die Berechtigungen ab. */
function einrichten() {
  const sh = sheet_();
  const folder = folder_();
  Logger.log('Fertig! Tabelle: %s | Bilder-Ordner: %s', sh.getParent().getUrl(), folder.getUrl());
}

/** Liefert die Web-App aus. */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Prompt Saver')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------------------------------------------------------------------------
// Aufrufe aus der Web-App (google.script.run.…)
// ---------------------------------------------------------------------------

function getInfo() {
  return { sheetUrl: spreadsheet_().getUrl(), folderUrl: folder_().getUrl() };
}

function listEntries() {
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HEADERS.length).getValues()
    .filter(r => r[COL.id - 1] && r[COL.imageId - 1])
    .map(rowToEntry_);
}

/**
 * Speichert ein (bereits im Browser verkleinertes) Bild.
 * e = { prompt, fileName, createdAt, width, height, originalSize,
 *       image: { data: base64, mime }, thumb: { data: base64, mime } }
 */
function saveEntry(e) {
  const id = Utilities.getUuid();
  const ext = m => (m === 'image/webp' ? 'webp' : 'jpg');
  const image = folder_().createFile(
    Utilities.newBlob(Utilities.base64Decode(e.image.data), e.image.mime, id + '.' + ext(e.image.mime)));
  const thumb = thumbFolder_().createFile(
    Utilities.newBlob(Utilities.base64Decode(e.thumb.data), e.thumb.mime, id + '_vorschau.' + ext(e.thumb.mime)));
  if (e.prompt) image.setDescription(String(e.prompt).slice(0, 4000)); // Prompt auch in Drive durchsuchbar

  const size = Utilities.base64Decode(e.image.data).length;
  const row = [
    id,
    new Date(e.createdAt || Date.now()),
    text_(e.prompt),
    '=HYPERLINK("' + image.getUrl() + '";"öffnen")',
    image.getId(),
    thumb.getId(),
    e.width || '',
    e.height || '',
    Math.round(size / 1024),
    Math.round((e.originalSize || 0) / 1024),
    text_(e.fileName),
  ];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = sheet_();
    sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
  } finally {
    lock.releaseLock();
  }
  return {
    id,
    createdAt: new Date(e.createdAt || Date.now()).getTime(),
    prompt: String(e.prompt || ''),
    imageId: image.getId(),
    thumbId: thumb.getId(),
    width: e.width || 0,
    height: e.height || 0,
    size,
    originalSize: e.originalSize || 0,
    fileName: String(e.fileName || ''),
  };
}

function updatePrompt(id, prompt) {
  const row = findRow_(id);
  sheet_().getRange(row, COL.prompt).setValue(text_(prompt));
  const imageId = sheet_().getRange(row, COL.imageId).getValue();
  try { DriveApp.getFileById(imageId).setDescription(String(prompt || '').slice(0, 4000)); } catch (err) { /* egal */ }
  return true;
}

function deleteEntry(id) {
  const row = findRow_(id);
  const sh = sheet_();
  const values = sh.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  [values[COL.imageId - 1], values[COL.thumbId - 1]].forEach(fileId => {
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (err) { /* schon weg */ }
  });
  sh.deleteRow(row);
  return true;
}

/** Vorschaubilder als data-URLs, { thumbId: 'data:image/webp;base64,…' } */
function getThumbs(ids) {
  const out = {};
  (ids || []).slice(0, 50).forEach(fileId => {
    try { out[fileId] = dataUrl_(DriveApp.getFileById(fileId).getBlob()); } catch (err) { out[fileId] = ''; }
  });
  return out;
}

/** Großes Bild als data-URL */
function getImage(fileId) {
  return dataUrl_(DriveApp.getFileById(fileId).getBlob());
}

// ---------------------------------------------------------------------------
// Hilfsfunktionen
// ---------------------------------------------------------------------------

function spreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('sheetId');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Kein Google Sheet gefunden. Bitte das Skript über Erweiterungen → Apps Script im Sheet anlegen und "einrichten" ausführen.');
  props.setProperty('sheetId', ss.getId());
  return ss;
}

function sheet_() {
  const ss = spreadsheet_();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.setColumnWidth(COL.id, 80);
    sh.setColumnWidth(COL.date, 140);
    sh.setColumnWidth(COL.prompt, 600);
    sh.getRange('C:C').setWrap(true);
    sh.getRange('B:B').setNumberFormat('dd.MM.yyyy HH:mm');
    sh.hideColumns(COL.imageId, 2); // interne IDs ausblenden
  }
  return sh;
}

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('folderId');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (err) { /* neu anlegen */ }
  }
  const f = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('folderId', f.getId());
  props.deleteProperty('thumbFolderId');
  return f;
}

function thumbFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('thumbFolderId');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (err) { /* neu anlegen */ }
  }
  const f = folder_().createFolder(THUMB_FOLDER_NAME);
  props.setProperty('thumbFolderId', f.getId());
  return f;
}

function findRow_(id) {
  const sh = sheet_();
  const cell = sh.getRange(2, COL.id, Math.max(1, sh.getLastRow() - 1), 1)
    .createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!cell) throw new Error('Eintrag nicht gefunden – wurde die Zeile in der Tabelle gelöscht?');
  return cell.getRow();
}

function rowToEntry_(r) {
  const d = r[COL.date - 1];
  return {
    id: String(r[COL.id - 1]),
    createdAt: d instanceof Date ? d.getTime() : (Date.parse(d) || 0),
    prompt: String(r[COL.prompt - 1] || ''),
    imageId: String(r[COL.imageId - 1]),
    thumbId: String(r[COL.thumbId - 1]),
    width: Number(r[COL.width - 1]) || 0,
    height: Number(r[COL.height - 1]) || 0,
    size: (Number(r[COL.size - 1]) || 0) * 1024,
    originalSize: (Number(r[COL.orig - 1]) || 0) * 1024,
    fileName: String(r[COL.name - 1] || ''),
  };
}

/** Text so speichern, dass Sheets ihn nicht als Formel/Zahl deutet (z. B. Prompts mit "--ar" oder "="). */
function text_(s) {
  s = String(s || '');
  return /^[=+\-@']/.test(s) || /^\d/.test(s) ? "'" + s : s;
}

function dataUrl_(blob) {
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}
