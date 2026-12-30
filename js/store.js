// 올린 파일은 이 브라우저 안(IndexedDB)에만 저장한다
const Store = (() => {
  let db = null;
  const open = new Promise(res => {
    try {
      const q = indexedDB.open('gpxviewer', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('files', { keyPath: 'id' });
      q.onsuccess = () => { db = q.result; res(); };
      q.onerror = q.onblocked = () => res();
    } catch (e) { res(); }
  });
  const run = async (mode, f) => {
    await open; if (!db) return null;
    return new Promise(res => { const tx = db.transaction('files', mode), q = f(tx.objectStore('files')); tx.oncomplete = () => res(q.result); tx.onerror = tx.onabort = () => res(null); });
  };
  const ls = { get: k => { try { return localStorage.getItem('gpx-' + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('gpx-' + k, v); } catch (e) {} } };
  return { ls,
    all: async () => (await run('readonly', s => s.getAll())) || [],
    put: f => run('readwrite', s => s.put(f)),
    del: id => run('readwrite', s => s.delete(id)) };
})();
