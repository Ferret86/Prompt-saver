// Bildverarbeitung komplett im Browser: Verkleinern + Prompt aus PNG-Metadaten lesen.

/**
 * Verkleinert ein Bild auf maxEdge (längste Kante) und kodiert es neu.
 * Wird schrittweise halbiert, damit starke Verkleinerungen nicht pixelig werden.
 */
export async function resizeImage(file, { maxEdge = 1600, quality = 0.85, format = 'image/webp' } = {}) {
  const bitmap = await createImageBitmap(file);
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  let source = bitmap;
  let w = srcW;
  let h = srcH;
  // Halbieren, solange das Ziel weniger als die Hälfte der aktuellen Größe ist
  while (w / 2 >= targetW && h / 2 >= targetH) {
    w = Math.round(w / 2);
    h = Math.round(h / 2);
    source = draw(source, w, h);
  }
  const canvas = draw(source, targetW, targetH);
  bitmap.close?.();

  let blob = await toBlob(canvas, format, quality);
  // Ältere Safari-Versionen können kein WebP kodieren und liefern PNG -> JPEG nehmen
  if (blob.type !== format) blob = await toBlob(canvas, 'image/jpeg', quality);
  return { blob, width: targetW, height: targetH, originalWidth: srcW, originalHeight: srcH };
}

function draw(source, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

function toBlob(canvas, type, quality) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Bild konnte nicht kodiert werden'))), type, quality));
}

/**
 * Liest Text-Chunks aus PNG-Dateien (Stable Diffusion / A1111 / Forge / NovelAI / ComfyUI u. a.)
 * und versucht daraus Prompt, negativen Prompt und Modell zu gewinnen.
 */
export async function readPromptMetadata(file) {
  if (file.type && file.type !== 'image/png') return null;
  let chunks;
  try {
    chunks = await readPngTextChunks(await file.arrayBuffer());
  } catch {
    return null;
  }
  if (!chunks || !Object.keys(chunks).length) return null;

  // Automatic1111 / Forge / Fooocus (A1111-Format)
  if (chunks.parameters) return parseA1111(chunks.parameters);

  // NovelAI: "Description" = Prompt, "Comment" = JSON mit uc (negativ)
  if (chunks.Comment) {
    try {
      const c = JSON.parse(chunks.Comment);
      return {
        prompt: c.prompt || chunks.Description || '',
        negativePrompt: c.uc || '',
        model: chunks.Source || 'NovelAI',
        notes: settingsLine(c, ['steps', 'scale', 'sampler', 'seed', 'width', 'height']),
      };
    } catch { /* weiter */ }
  }

  // ComfyUI: "prompt" ist ein Node-Graph als JSON -> Text-Encoder-Eingaben einsammeln
  if (chunks.prompt) {
    try {
      const graph = JSON.parse(chunks.prompt);
      const texts = Object.values(graph)
        .filter(n => n && n.inputs && typeof n.inputs.text === 'string' && n.inputs.text.trim())
        .map(n => n.inputs.text.trim());
      const ckpt = Object.values(graph).find(n => n?.inputs?.ckpt_name || n?.inputs?.unet_name);
      if (texts.length) {
        return {
          prompt: texts[0],
          negativePrompt: texts[1] || '',
          model: ckpt ? (ckpt.inputs.ckpt_name || ckpt.inputs.unet_name) : 'ComfyUI',
          notes: '',
        };
      }
    } catch { /* weiter */ }
  }

  const generic = chunks.Description || chunks.description || chunks.Title || chunks.Comment;
  if (generic) return { prompt: generic, negativePrompt: '', model: chunks.Software || chunks.Source || '', notes: '' };
  return null;
}

function settingsLine(obj, keys) {
  return keys.filter(k => obj[k] !== undefined).map(k => `${k}: ${obj[k]}`).join(', ');
}

function parseA1111(text) {
  const lines = text.split('\n');
  let i = lines.findIndex(l => /^Steps: /.test(l));
  const settings = i >= 0 ? lines.slice(i).join('\n') : '';
  const head = (i >= 0 ? lines.slice(0, i) : lines).join('\n');
  const negIdx = head.indexOf('Negative prompt:');
  const prompt = (negIdx >= 0 ? head.slice(0, negIdx) : head).trim();
  const negativePrompt = negIdx >= 0 ? head.slice(negIdx + 'Negative prompt:'.length).trim() : '';
  const model = (settings.match(/(?:^|, )Model: ([^,]+)/) || [])[1] || '';
  return { prompt, negativePrompt, model: model.trim(), notes: settings.trim() };
}

async function readPngTextChunks(buf) {
  const bytes = new Uint8Array(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => bytes[i] === b)) return null;
  const view = new DataView(buf);
  const latin1 = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  const out = {};
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const type = latin1.decode(bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'tEXt') {
      const z = data.indexOf(0);
      out[latin1.decode(data.subarray(0, z))] = latin1.decode(data.subarray(z + 1));
    } else if (type === 'iTXt') {
      const z = data.indexOf(0);
      const key = latin1.decode(data.subarray(0, z));
      const compressed = data[z + 1] === 1;
      let p = z + 3;
      p = data.indexOf(0, p) + 1; // Sprach-Tag
      p = data.indexOf(0, p) + 1; // übersetztes Schlüsselwort
      const raw = data.subarray(p);
      out[key] = compressed ? utf8.decode(await inflate(raw)) : utf8.decode(raw);
    } else if (type === 'zTXt') {
      const z = data.indexOf(0);
      out[latin1.decode(data.subarray(0, z))] = latin1.decode(await inflate(data.subarray(z + 2)));
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  return out;
}

async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export async function dataURLToBlob(url) {
  return (await fetch(url)).blob();
}
