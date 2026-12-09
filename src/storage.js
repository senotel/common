// Persistence: worlds + edited chunks in IndexedDB, settings in localStorage.
const DB = 'common-game', VER = 1;
let dbp = null;

function open() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      // Embedded pages may block storage or never answer: give up quickly and play from memory.
      const timer = setTimeout(() => rej(new Error('storage timed out')), 1500);
      const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks');
      };
      r.onsuccess = () => { clearTimeout(timer); res(r.result); };
      r.onerror = r.onblocked = () => { clearTimeout(timer); rej(r.error || new Error('storage blocked')); };
    });
  return dbp;
}
const mem = { worlds: new Map(), chunks: new Map() };
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function store(name, mode) { return (await open()).transaction(name, mode).objectStore(name); }
const range = (id) => IDBKeyRange.bound(id + '|', id + '|￿');

export const Storage = {
  async listWorlds() { try { return (await req((await store('worlds', 'readonly')).getAll())).sort((a, b) => b.played - a.played); } catch { return [...mem.worlds.values()].sort((a, b) => b.played - a.played); } },
  async putWorld(meta) { try { await req((await store('worlds', 'readwrite')).put(meta)); } catch { mem.worlds.set(meta.id, meta); } },
  async deleteWorld(id) {
    mem.worlds.delete(id);
    for (const k of [...mem.chunks.keys()]) if (k.startsWith(id + '|')) mem.chunks.delete(k);
    try {
      await req((await store('worlds', 'readwrite')).delete(id));
      await req((await store('chunks', 'readwrite')).delete(range(id)));
    } catch { /* memory only */ }
  },
  async chunkKeys(id) {
    try { return new Set((await req((await store('chunks', 'readonly')).getAllKeys(range(id)))).map((k) => +k.split('|')[1])); } catch { return new Set([...mem.chunks.keys()].filter((k) => k.startsWith(id + '|')).map((k) => +k.split('|')[1])); }
  },
  async getChunk(id, key) { try { return await req((await store('chunks', 'readonly')).get(id + '|' + key)); } catch { return mem.chunks.get(id + '|' + key) || null; } },
  async putChunk(id, key, blocks) { try { await req((await store('chunks', 'readwrite')).put(blocks.slice(), id + '|' + key)); } catch { mem.chunks.set(id + '|' + key, blocks.slice()); } },
};

export const DEFAULTS = { radius: 8, fov: 75, sens: 1, volume: 0.7, clouds: true, bob: true, debug: false, dayLength: 20 };
export function loadSettings() {
  try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('common-settings') || '{}')); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) { try { localStorage.setItem('common-settings', JSON.stringify(s)); } catch { /* private mode */ } }
