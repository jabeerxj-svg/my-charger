// التخزين على الجهاز فقط (IndexedDB). لا يوجد أي اتصال بخادم
'use strict';
const Store = (() => {
  const KEEP = 10;
  let db;
  const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('تعذر الحفظ')); });
  const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  function open() {
    return new Promise((ok, no) => {
      const r = indexedDB.open('my-charger', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('photos');
        r.result.createObjectStore('snapshots', { autoIncrement: true });
      };
      r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); ok(); };
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('أغلق نسخ التطبيق المفتوحة الأخرى'));
    });
  }

  const get = key => ask(db.transaction('kv').objectStore('kv').get(key));
  async function set(key, value) { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); await done(tx); }

  // الوضع السابق والجديد يُحفظان في عملية واحدة: إما كلاهما أو لا شيء
  async function save(next, prev) {
    const tx = db.transaction(['kv', 'snapshots'], 'readwrite'), s = tx.objectStore('snapshots');
    if (prev) {
      s.add({ at: Date.now(), data: prev });
      const keys = s.getAllKeys();
      keys.onsuccess = () => keys.result.slice(0, Math.max(0, keys.result.length - KEEP)).forEach(k => s.delete(k));
    }
    tx.objectStore('kv').put(next, 'data');
    await done(tx);
  }

  const snapshots = async () => (await ask(db.transaction('snapshots').objectStore('snapshots').getAll())).reverse();

  async function putPhotos(list) {
    const tx = db.transaction('photos', 'readwrite'), s = tx.objectStore('photos');
    list.forEach(p => s.put({ type: p.type, buf: p.buf }, p.id));
    await done(tx);
  }
  const photo = id => ask(db.transaction('photos').objectStore('photos').get(id));

  // تُحذف الصورة فقط إذا لم تعد مذكورة في البيانات ولا في أي نسخة سابقة
  async function sweep(data) {
    const used = new Set(L.photoIds(data));
    (await snapshots()).forEach(s => L.photoIds(s.data).forEach(p => used.add(p)));
    const tx = db.transaction('photos', 'readwrite'), s = tx.objectStore('photos'), r = s.getAllKeys();
    r.onsuccess = () => r.result.filter(k => !used.has(k)).forEach(k => s.delete(k));
    await done(tx);
  }

  return { open, get, set, save, snapshots, putPhotos, photo, sweep };
})();
