import { CLOUDINARY_CONFIG, isCloudinaryReady } from './firebase-config.js?v=v14';

const DB_NAME = 'NotesBoardDB';
const DB_VER = 1;
const STORE = 'blobs';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function putBlob(id, blob, meta = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, blob, name: meta.name || "", mime: blob.type || meta.mime || "", savedAt: Date.now() });
    tx.oncomplete = () => resolve(id);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBlob(id) {
  if (!id) return null;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteBlob(id) {
  if (!id) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function uploadToCloudinary(blob, filename = "note") {
  if (!isCloudinaryReady() || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { url: "", offline: true };
  }
  const fd = new FormData();
  fd.append('file', blob, filename);
  fd.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
  const endpoint = 'https://api.cloudinary.com/v1_1/' + encodeURIComponent(CLOUDINARY_CONFIG.cloudName) + '/auto/upload';
  try {
    const res = await fetch(endpoint, { method: 'POST', body: fd });
    if (!res.ok) return { url: "", error: "HTTP " + res.status };
    const data = await res.json();
    return { url: String(data.secure_url || ""), publicId: String(data.public_id || "") };
  } catch (err) {
    return { url: "", error: String(err && err.message || err) };
  }
}
