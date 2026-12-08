import * as db from './db.js';
import { resizeImage, readPromptMetadata, formatBytes, blobToDataURL, dataURLToBlob } from './image.js';

const $ = s => document.querySelector(s);
const THUMB_EDGE = 400;

const DEFAULT_SETTINGS = { maxEdge: 1600, quality: 0.85, format: 'image/webp' };
let settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('ps-settings') || '{}') };

let entries = [];          // alle Metadaten (inkl. Vorschaubild-Blob)
let activeTags = new Set();
let thumbURLs = new Map(); // id -> objectURL
let queue = [];            // Upload-Warteschlange
let current = null;        // Eintrag in der Detailansicht
let currentURL = null;

// ---------- Start ----------
init();

async function init() {
  navigator.storage?.persist?.(); // Browser bitten, die Daten nicht automatisch zu löschen
  entries = await db.allEntries();
  render();
  bindEvents();
}

// ---------- Rendern ----------
function parseTags(s) {
  return [...new Set(String(s || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean))];
}

function filtered() {
  const terms = $('#search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = entries.filter(e => {
    if ([...activeTags].some(t => !e.tags.includes(t))) return false;
    if (!terms.length) return true;
    const hay = [e.prompt, e.negativePrompt, e.model, e.notes, e.tags.join(' ')].join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  });
  const dir = $('#sort').value === 'old' ? 1 : -1;
  return list.sort((a, b) => dir * (a.createdAt - b.createdAt));
}

function thumbURL(e) {
  if (!thumbURLs.has(e.id)) thumbURLs.set(e.id, URL.createObjectURL(e.thumb));
  return thumbURLs.get(e.id);
}

function render() {
  const list = filtered();
  const grid = $('#grid');
  grid.replaceChildren(...list.map(e => {
    const card = document.createElement('article');
    card.className = 'card';
    card.dataset.id = e.id;
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.src = thumbURL(e);
    img.alt = e.prompt.slice(0, 120);
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = e.prompt || '(kein Prompt)';
    card.append(img, cap);
    return card;
  }));
  $('#empty').hidden = entries.length > 0;
  $('#status').textContent = entries.length
    ? `${list.length} von ${entries.length} Bildern`
    : '';
  renderTags();
  renderModels();
}

function renderTags() {
  const counts = new Map();
  entries.forEach(e => e.tags.forEach(t => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = [...counts].sort((a, b) => b[1] - a[1]);
  $('#tagbar').replaceChildren(...tags.map(([t, n]) => {
    const b = document.createElement('button');
    b.className = 'tag' + (activeTags.has(t) ? ' active' : '');
    b.textContent = `${t} (${n})`;
    b.onclick = () => { activeTags.has(t) ? activeTags.delete(t) : activeTags.add(t); render(); };
    return b;
  }));
}

function renderModels() {
  const models = [...new Set(entries.map(e => e.model).filter(Boolean))].sort();
  $('#models').replaceChildren(...models.map(m => Object.assign(document.createElement('option'), { value: m })));
}

// ---------- Upload ----------
async function addFiles(files) {
  const images = [...files].filter(f => f.type.startsWith('image/'));
  if (!images.length) return;
  for (const file of images) {
    const meta = await readPromptMetadata(file);
    queue.push({ file, url: URL.createObjectURL(file), meta });
  }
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
        <label>Prompt<textarea rows="4" data-field="prompt" placeholder="Prompt einfügen …"></textarea></label>
        <label>Negativer Prompt (optional)<textarea rows="1" data-field="negativePrompt"></textarea></label>
        <div class="meta"></div>
      </div>`;
    row.querySelector('img').src = q.url;
    const p = row.querySelector('[data-field=prompt]');
    const n = row.querySelector('[data-field=negativePrompt]');
    p.value = q.prompt ?? q.meta?.prompt ?? '';
    n.value = q.negativePrompt ?? q.meta?.negativePrompt ?? '';
    p.oninput = () => (q.prompt = p.value);
    n.oninput = () => (q.negativePrompt = n.value);
    row.querySelector('.meta').textContent =
      `${q.file.name} · ${formatBytes(q.file.size)}` + (q.meta ? ' · Prompt aus Metadaten gelesen ✓' : '');
    row.querySelector('.rm').onclick = () => {
      URL.revokeObjectURL(q.url);
      queue.splice(i, 1);
      queue.length ? renderQueue() : $('#dlg-upload').close('cancel');
    };
    return row;
  }));
}

async function saveQueue() {
  const form = $('#form-upload');
  const sharedModel = form.model.value.trim();
  const sharedTags = parseTags(form.tags.value);
  const btn = $('#btn-save-upload');
  btn.disabled = true;
  let before = 0, after = 0;
  try {
    for (let i = 0; i < queue.length; i++) {
      const q = queue[i];
      btn.textContent = `Verarbeite ${i + 1}/${queue.length} …`;
      const full = await resizeImage(q.file, settings);
      const thumb = await resizeImage(q.file, { maxEdge: THUMB_EDGE, quality: 0.8, format: settings.format });
      const entry = {
        id: crypto.randomUUID(),
        prompt: (q.prompt ?? q.meta?.prompt ?? '').trim(),
        negativePrompt: (q.negativePrompt ?? q.meta?.negativePrompt ?? '').trim(),
        model: sharedModel || q.meta?.model || '',
        tags: sharedTags,
        notes: q.meta?.notes || '',
        fileName: q.file.name,
        createdAt: Date.now() + i, // Reihenfolge beibehalten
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
    const count = queue.length;
    clearQueue();
    form.reset();
    $('#dlg-upload').close();
    render();
    flash(`${count} Bild(er) gespeichert – ${formatBytes(before)} → ${formatBytes(after)}`);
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

// ---------- Detailansicht ----------
async function openDetail(id) {
  current = entries.find(e => e.id === id);
  if (!current) return;
  const f = $('#form-detail');
  f.prompt.value = current.prompt;
  f.negativePrompt.value = current.negativePrompt;
  f.model.value = current.model;
  f.tags.value = current.tags.join(', ');
  f.notes.value = current.notes;
  $('#detail-info').textContent =
    `${current.width}×${current.height} · ${formatBytes(current.size)} (Original ${formatBytes(current.originalSize)}) · ` +
    new Date(current.createdAt).toLocaleString('de-DE');
  const img = $('#detail-img');
  img.src = thumbURL(current); // sofort Vorschau zeigen
  $('#dlg-detail').showModal();
  const blob = await db.getImage(current.id);
  if (blob && current?.id === id) {
    if (currentURL) URL.revokeObjectURL(currentURL);
    currentURL = URL.createObjectURL(blob);
    img.src = currentURL;
  }
}

async function saveDetail(ev) {
  ev.preventDefault();
  const f = $('#form-detail');
  Object.assign(current, {
    prompt: f.prompt.value.trim(),
    negativePrompt: f.negativePrompt.value.trim(),
    model: f.model.value.trim(),
    tags: parseTags(f.tags.value),
    notes: f.notes.value.trim(),
  });
  await db.putEntry(current);
  $('#dlg-detail').close();
  render();
  flash('Gespeichert');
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
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (current.fileName || 'bild').replace(/\.[^.]+$/, '') + '.' + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Export / Import ----------
async function exportAll() {
  flash('Export wird erstellt …');
  const out = [];
  for (const e of entries) {
    const { thumb, ...meta } = e;
    out.push({ ...meta, thumb: await blobToDataURL(thumb), image: await blobToDataURL(await db.getImage(e.id)) });
  }
  const blob = new Blob([JSON.stringify({ app: 'prompt-saver', version: 1, entries: out })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `prompt-saver-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash(`${out.length} Einträge exportiert (${formatBytes(blob.size)})`);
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
      const entry = { ...meta, tags: meta.tags || [], thumb: await dataURLToBlob(thumb) };
      await db.putEntry(entry, await dataURLToBlob(image));
      entries.push(entry);
      n++;
    }
    render();
    flash(`${n} neue Einträge importiert`);
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  }
}

// ---------- Einstellungen ----------
async function openMenu() {
  const f = $('#form-settings');
  f.maxEdge.value = settings.maxEdge;
  f.quality.value = settings.quality;
  f.format.value = settings.format;
  const est = await navigator.storage?.estimate?.();
  $('#storage-info').textContent = est
    ? `Belegter Speicher: ${formatBytes(est.usage)} von ca. ${formatBytes(est.quota)} verfügbar`
    : '';
  $('#dlg-menu').showModal();
}

function saveSettings() {
  const f = $('#form-settings');
  settings = {
    maxEdge: Math.min(8192, Math.max(256, parseInt(f.maxEdge.value, 10) || DEFAULT_SETTINGS.maxEdge)),
    quality: Math.min(1, Math.max(0.5, parseFloat(f.quality.value) || DEFAULT_SETTINGS.quality)),
    format: f.format.value,
  };
  localStorage.setItem('ps-settings', JSON.stringify(settings));
  flash('Einstellungen gespeichert');
}

// ---------- Hilfen ----------
let flashTimer;
function flash(msg) {
  const el = $('#status');
  el.textContent = msg;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(render, 4000);
}

function bindEvents() {
  $('#search').addEventListener('input', render);
  $('#sort').addEventListener('change', render);
  $('#btn-add').onclick = () => $('#file-input').click();
  $('#file-input').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
  $('#grid').addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (card) openDetail(card.dataset.id);
  });

  $('#btn-cancel-upload').onclick = () => $('#dlg-upload').close();
  $('#dlg-upload').addEventListener('close', clearQueue);
  $('#btn-close-menu').onclick = () => $('#dlg-menu').close();
  $('#form-upload').addEventListener('submit', e => {
    if (e.submitter?.value === 'save') { e.preventDefault(); saveQueue(); }
  });

  $('#form-detail').addEventListener('submit', saveDetail);
  $('#btn-close').onclick = () => $('#dlg-detail').close();
  $('#btn-delete').onclick = deleteCurrent;
  $('#btn-download').onclick = downloadCurrent;
  $('#dlg-detail').addEventListener('close', () => {
    if (currentURL) URL.revokeObjectURL(currentURL);
    currentURL = null;
    current = null;
  });
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
    await navigator.clipboard.writeText($('#form-detail')[b.dataset.copy].value);
    const old = b.textContent;
    b.textContent = 'Kopiert ✓';
    setTimeout(() => (b.textContent = old), 1200);
  });

  $('#btn-menu').onclick = openMenu;
  $('#form-settings').addEventListener('submit', e => {
    if (e.submitter?.value === 'save') saveSettings();
  });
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
