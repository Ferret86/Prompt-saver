// Bildverarbeitung komplett im Browser: Verkleinern und neu kodieren.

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
