import * as db from './db.js';
import { resizeImage, formatBytes, blobToDataURL, dataURLToBlob } from './image.js';

const $ = s => document.querySelector(s);
const THUMB_EDGE = 480;

const DEFAULT_SETTINGS = { maxEdge: 1600, quality: 0.85, format: 'image/webp' };
let settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('ps-settings') || '{}') };

let entries = [];
const thumbURLs = new Map(); // id -> objectURL
let queue = [];
let current = null;
let currentURL = null;

init();

async function init() {
  navigator.storage?.persist?.(); // Browser bitten, die Daten nicht automatisch zu löschen
  entries = await db.allEntries();
  render();
  bindEvents();
}

// ---------- Galerie ----------
function filtered() {
  const terms = $('#search').value.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .filter(e => terms.every(t => e.prompt.toLowerCase().includes(t)))
    .sort((a, b) => b.createdAt - a.createdAt);
}

function thumbURL(e) {
  if (!thumbURLs.has(e.id)) thumbURLs.set(e.id, URL.createObjectURL(e.thumb));
  return thumbURLs.get(e.id);
}

function render() {
  const list = filtered();
  $('#grid').replaceChildren(...list.map(e => {
    const tile = document.createElement('article');
    tile.className = 'tile';
    tile.dataset.id = e.id;
    tile.title = e.prompt ? 'Klicken zum Kopieren:\n' + e.prompt : '(kein Prompt)';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = thumbURL(e);
    img.alt = e.prompt.slice(0, 120);
    const edit = document.createElement('button');
    edit.className = 'edit';
    edit.type = 'button';
    edit.textContent = '✎';
    edit.setAttribute('aria-label', 'Bearbeiten');
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = e.prompt || '(kein Prompt)';
    tile.append(img, edit, cap);
    return tile;
  }));
  $('#empty').hidden = entries.length > 0;
  $('#status').textContent = entries.length > 0 && list.length !== entries.length
    ? `${list.length} von ${entries.length} Bildern` : '';
}

async function copyPrompt(tile) {
  const entry = entries.find(e => e.id === tile.dataset.id);
  if (!entry?.prompt) return toast('Kein Prompt hinterlegt');
  try {
    await navigator.clipboard.writeText(entry.prompt);
  } catch {
    // Fallback für Browser ohne Clipboard-API
    const ta = Object.assign(document.createElement('textarea'), { value: entry.prompt });
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  tile.classList.remove('copied');
  void tile.offsetWidth; // Animation neu starten
  tile.classList.add('copied');
  toast('Prompt kopiert ✓');
}

// ---------- Upload ----------
function addFiles(files) {
  const images = [...files].filter(f => f.type.startsWith('image/'));
  if (!images.length) return;
  images.forEach(file => queue.push({ file, url: URL.createObjectURL(file), prompt: '' }));
  renderQueue();
  const dlg = $('#dlg-upload');
  if (!dlg.open) dlg.showModal();
}

function renderQueue() {
  $('#queue').replaceChildren(...queue.map((q, i) => {
    const row = document.createElement('div');
    row.className = 'qitem';
    row.innerHTML = `
      <img alt="">
      <div>
        <button type="button" class="rm">Entfernen</button>
        <label>Eigener Prompt (optional)<textarea rows="3"></textarea></label>
        <div class="meta"></div>
      </div>`;
    row.querySelector('img').src = q.url;
    const ta = row.querySelector('textarea');
    ta.value = q.prompt;
    ta.oninput = () => (q.prompt = ta.value);
    row.querySelector('.meta').textContent = `${q.file.name} · ${formatBytes(q.file.size)}`;
    row.querySelector('.rm').onclick = () => {
      URL.revokeObjectURL(q.url);
      queue.splice(i, 1);
      queue.length ? renderQueue() : $('#dlg-upload').close();
    };
    return row;
  }));
}

async function saveQueue(ev) {
  ev.preventDefault();
  const form = $('#form-upload');
  const shared = form.shared.value.trim();
  const btn = $('#btn-save-upload');
  btn.disabled = true;
  let before = 0, after = 0;
  const count = queue.length;
  try {
    const now = Date.now();
    for (let i = 0; i < count; i++) {
      const q = queue[i];
      btn.textContent = `Verarbeite ${i + 1}/${count} …`;
      const full = await resizeImage(q.file, settings);
      const thumb = await resizeImage(q.file, { maxEdge: THUMB_EDGE, quality: 0.8, format: settings.format });
      const entry = {
        id: crypto.randomUUID(),
        prompt: q.prompt.trim() || shared,
        fileName: q.file.name,
        createdAt: now + (count - i), // erstes Bild der Auswahl steht oben
        width: full.width,
        height: full.height,
        originalSize: q.file.size,
        size: full.blob.size,
        thumb: thumb.blob,
      };
      await db.putEntry(entry, full.blob);
      entries.push(entry);
      before += q.file.size;
      after += full.blob.size;
    }
    form.reset();
    $('#dlg-upload').close();
    render();
    toast(`${count} Bild(er) gespeichert · ${formatBytes(before)} → ${formatBytes(after)}`, 3500);
  } catch (err) {
    console.error(err);
    alert('Fehler beim Speichern: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Speichern';
  }
}

function clearQueue() {
  queue.forEach(q => URL.revokeObjectURL(q.url));
  queue = [];
}

// ---------- Bearbeiten ----------
async function openDetail(id) {
  current = entries.find(e => e.id === id);
  if (!current) return;
  $('#form-detail').prompt.value = current.prompt;
  $('#detail-info').textContent =
    `${current.width}×${current.height} · ${formatBytes(current.size)} (Original ${formatBytes(current.originalSize)}) · ` +
    new Date(current.createdAt).toLocaleString('de-DE');
  const img = $('#detail-img');
  img.src = thumbURL(current);
  $('#dlg-detail').showModal();
  const blob = await db.getImage(id);
  if (blob && current?.id === id) {
    currentURL = URL.createObjectURL(blob);
    img.src = currentURL;
  }
}

async function saveDetail(ev) {
  ev.preventDefault();
  current.prompt = $('#form-detail').prompt.value.trim();
  await db.putEntry(current);
  $('#dlg-detail').close();
  render();
  toast('Gespeichert');
}

async function deleteCurrent() {
  if (!confirm('Dieses Bild wirklich löschen?')) return;
  await db.deleteEntry(current.id);
  URL.revokeObjectURL(thumbURLs.get(current.id));
  thumbURLs.delete(current.id);
  entries = entries.filter(e => e.id !== current.id);
  $('#dlg-detail').close();
  render();
}

async function downloadCurrent() {
  const blob = await db.getImage(current.id);
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  download(blob, (current.fileName || 'bild').replace(/\.[^.]+$/, '') + '.' + ext);
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Sicherung ----------
async function exportAll() {
  toast('Export wird erstellt …');
  const out = [];
  for (const e of entries) {
    const { thumb, ...meta } = e;
    out.push({ ...meta, thumb: await blobToDataURL(thumb), image: await blobToDataURL(await db.getImage(e.id)) });
  }
  const blob = new Blob([JSON.stringify({ app: 'prompt-saver', version: 1, entries: out })], { type: 'application/json' });
  download(blob, `prompt-saver-backup-${new Date().toISOString().slice(0, 10)}.json`);
  toast(`${out.length} Einträge exportiert (${formatBytes(blob.size)})`, 3500);
}

async function importFile(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'prompt-saver') throw new Error('Keine Prompt-Saver-Sicherung');
    const known = new Set(entries.map(e => e.id));
    let n = 0;
    for (const raw of data.entries) {
      if (known.has(raw.id)) continue;
      const { image, thumb, ...meta } = raw;
      const entry = { ...meta, prompt: meta.prompt || '', thumb: await dataURLToBlob(thumb) };
      await db.putEntry(entry, await dataURLToBlob(image));
      entries.push(entry);
      n++;
    }
    render();
    toast(`${n} neue Einträge importiert`, 3500);
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  }
}

// ---------- Einstellungen ----------
async function openMenu() {
  const f = $('#form-settings');
  f.maxEdge.value = settings.maxEdge;
  f.quality.value = settings.quality;
  const est = await navigator.storage?.estimate?.();
  $('#storage-info').textContent = est
    ? `${entries.length} Bilder · belegt: ${formatBytes(est.usage)} von ca. ${formatBytes(est.quota)}`
    : '';
  $('#dlg-menu').showModal();
}

function saveSettings(ev) {
  ev.preventDefault();
  const f = $('#form-settings');
  settings = {
    ...settings,
    maxEdge: Math.min(8192, Math.max(256, parseInt(f.maxEdge.value, 10) || DEFAULT_SETTINGS.maxEdge)),
    quality: Math.min(1, Math.max(0.5, parseFloat(f.quality.value) || DEFAULT_SETTINGS.quality)),
  };
  localStorage.setItem('ps-settings', JSON.stringify(settings));
  $('#dlg-menu').close();
  toast('Einstellungen gespeichert');
}

// ---------- Hilfen ----------
let toastTimer;
function toast(msg, ms = 1500) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

function bindEvents() {
  $('#search').addEventListener('input', render);
  $('#btn-add').onclick = () => $('#file-input').click();
  $('#file-input').onchange = e => { addFiles(e.target.files); e.target.value = ''; };

  $('#grid').addEventListener('click', e => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    if (e.target.closest('.edit')) openDetail(tile.dataset.id);
    else copyPrompt(tile);
  });

  $('#form-upload').addEventListener('submit', saveQueue);
  $('#btn-cancel-upload').onclick = () => $('#dlg-upload').close();
  $('#dlg-upload').addEventListener('close', clearQueue);

  $('#form-detail').addEventListener('submit', saveDetail);
  $('#btn-close').onclick = () => $('#dlg-detail').close();
  $('#btn-delete').onclick = deleteCurrent;
  $('#btn-download').onclick = downloadCurrent;
  $('#dlg-detail').addEventListener('close', () => {
    if (currentURL) URL.revokeObjectURL(currentURL);
    currentURL = null;
    current = null;
  });

  $('#btn-menu').onclick = openMenu;
  $('#form-settings').addEventListener('submit', saveSettings);
  $('#btn-close-menu').onclick = () => $('#dlg-menu').close();
  $('#btn-export').onclick = exportAll;
  $('#btn-import').onclick = () => $('#import-input').click();
  $('#import-input').onchange = e => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; };

  // Drag & Drop
  let depth = 0;
  window.addEventListener('dragenter', e => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    depth++;
    $('#dropzone').hidden = false;
  });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#dropzone').hidden = true; } });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => {
    e.preventDefault();
    depth = 0;
    $('#dropzone').hidden = true;
    addFiles(e.dataTransfer.files);
  });

  // Einfügen aus der Zwischenablage (Strg+V)
  window.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
}
