// Speicher-Schicht: entweder lokal (IndexedDB) oder online (Supabase).
// Beide liefern dieselbe Schnittstelle:
//   list()                    -> Einträge (neueste zuerst), jeder mit thumbUrl
//   refreshThumbs(entries)    -> Vorschau-URLs erneuern (nur online nötig)
//   add(meta, full, thumb)    -> neuer Eintrag
//   update(entry)             -> Prompt speichern
//   remove(entry)
//   getImage(entry)           -> Blob des großen Bildes

import * as db from './db.js';

// ---------- Lokal ----------
export function createLocalStore() {
  const withUrl = e => ({ ...e, thumbUrl: URL.createObjectURL(e.thumb) });
  return {
    mode: 'local',
    async list() {
      return (await db.allEntries()).map(withUrl);
    },
    async refreshThumbs() {},
    async add(meta, full, thumb) {
      const entry = { ...meta, id: meta.id || crypto.randomUUID(), thumb };
      await db.putEntry(entry, full);
      return withUrl(entry);
    },
    async update(entry) {
      const { thumbUrl, ...rest } = entry;
      await db.putEntry(rest);
    },
    async remove(entry) {
      await db.deleteEntry(entry.id);
      URL.revokeObjectURL(entry.thumbUrl);
    },
    getImage: entry => db.getImage(entry.id),
  };
}

// ---------- Online (Supabase) ----------
const BUCKET = 'images';
const SIGN_SECONDS = 60 * 60 * 24; // Vorschau-Links gelten 24 h

export async function createCloudStore(url, anonKey) {
  const { createClient } = await import('../vendor/supabase.js');
  const sb = createClient(url, anonKey);
  const must = ({ data, error }) => { if (error) throw error; return data; };

  const toEntry = r => ({
    id: r.id,
    prompt: r.prompt || '',
    imagePath: r.image_path,
    thumbPath: r.thumb_path,
    fileName: r.file_name,
    width: r.width,
    height: r.height,
    size: r.size,
    originalSize: r.original_size,
    createdAt: Date.parse(r.created_at),
  });

  async function sign(entries) {
    for (let i = 0; i < entries.length; i += 500) {
      const chunk = entries.slice(i, i + 500);
      const urls = must(await sb.storage.from(BUCKET).createSignedUrls(chunk.map(e => e.thumbPath), SIGN_SECONDS));
      const byPath = new Map(urls.map(u => [u.path, u.signedUrl]));
      chunk.forEach(e => { e.thumbUrl = byPath.get(e.thumbPath) || ''; });
    }
  }

  const store = {
    mode: 'cloud',
    async session() {
      return must(await sb.auth.getSession()).session;
    },
    async signIn(email, password) {
      must(await sb.auth.signInWithPassword({ email, password }));
    },
    async signOut() {
      await sb.auth.signOut();
    },
    async list() {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const page = must(await sb.from('prompts').select('*')
          .order('created_at', { ascending: false }).range(from, from + 999));
        rows.push(...page);
        if (page.length < 1000) break;
      }
      const entries = rows.map(toEntry);
      await sign(entries);
      return entries;
    },
    refreshThumbs: sign,
    async add(meta, full, thumb) {
      const uid = (await store.session()).user.id;
      const id = meta.id || crypto.randomUUID();
      const ext = b => (b.type === 'image/webp' ? 'webp' : 'jpg');
      const imagePath = `${uid}/${id}.${ext(full)}`;
      const thumbPath = `${uid}/${id}_thumb.${ext(thumb)}`;
      const opts = b => ({ contentType: b.type, cacheControl: '31536000', upsert: true });
      must(await sb.storage.from(BUCKET).upload(imagePath, full, opts(full)));
      must(await sb.storage.from(BUCKET).upload(thumbPath, thumb, opts(thumb)));
      const row = must(await sb.from('prompts').insert({
        id,
        prompt: meta.prompt,
        image_path: imagePath,
        thumb_path: thumbPath,
        file_name: meta.fileName,
        width: meta.width,
        height: meta.height,
        size: meta.size,
        original_size: meta.originalSize,
        created_at: new Date(meta.createdAt).toISOString(),
      }).select().single());
      // Vorschau direkt aus dem lokalen Blob anzeigen – spart eine Anfrage
      return { ...toEntry(row), thumbUrl: URL.createObjectURL(thumb) };
    },
    async update(entry) {
      must(await sb.from('prompts').update({ prompt: entry.prompt }).eq('id', entry.id));
    },
    async remove(entry) {
      must(await sb.from('prompts').delete().eq('id', entry.id));
      await sb.storage.from(BUCKET).remove([entry.imagePath, entry.thumbPath]);
    },
    async getImage(entry) {
      return must(await sb.storage.from(BUCKET).download(entry.imagePath));
    },
  };
  return store;
}
