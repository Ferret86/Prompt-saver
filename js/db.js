// Kleine IndexedDB-Hülle.
// "entries": Metadaten + Vorschaubild (klein, für das Raster)
// "images":  das verkleinerte Vollbild (wird erst in der Detailansicht geladen)

const DB_NAME = 'prompt-saver';
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function allEntries() {
  const db = await open();
  return request(db.transaction('entries').objectStore('entries').getAll());
}

export async function getImage(id) {
  const db = await open();
  return request(db.transaction('images').objectStore('images').get(id));
}

export async function putEntry(entry, imageBlob) {
  const db = await open();
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  tx.objectStore('entries').put(entry);
  if (imageBlob) tx.objectStore('images').put(imageBlob, entry.id);
  return done(tx);
}

export async function deleteEntry(id) {
  const db = await open();
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  tx.objectStore('entries').delete(id);
  tx.objectStore('images').delete(id);
  return done(tx);
}
