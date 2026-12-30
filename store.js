// التخزين على الجهاز فقط (IndexedDB). لا يوجد أي اتصال بخادم
'use strict';
const Store = (() => {
  const KEEP = 10;
  let db = null, opening = null;
  const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new DOMException('تعذر الحفظ', 'AbortError')); });
  const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  function open() {
    if (db) return Promise.resolve(db);
    if (!opening) opening = new Promise((ok, no) => {
      const r = indexedDB.open('my-charger', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('photos');
        r.result.createObjectStore('snapshots', { autoIncrement: true });
      };
      r.onsuccess = () => {
        const c = db = r.result;
        const drop = () => { if (db === c) db = null; };
        c.onclose = drop;
        c.onversionchange = () => { c.close(); drop(); };
        ok(c);
      };
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('أغلق نسخ التطبيق المفتوحة الأخرى'));
    }).finally(() => { opening = null; });
    return opening;
  }

  // يغلق iOS الاتصال أحيانًا عند الانتقال إلى تطبيق آخر، فنعيد فتحه ونكرر العملية مرة واحدة.
  // التكرار آمن: العملية الفاشلة لا تُحفظ منها أي أجزاء
  const LOST = ['InvalidStateError', 'UnknownError', 'AbortError', 'TransactionInactiveError'];
  async function run(work) {
    const c = await open();
    try { return await work(c); } catch (e) {
      if (!e || !LOST.includes(e.name)) throw e;
      // قد تكون عملية أخرى أعادت فتحه، فلا نغلق إلا الاتصال الذي فشل
      if (db === c) { db = null; c.close(); }
      return work(await open());
    }
  }

  const get = key => run(db => ask(db.transaction('kv').objectStore('kv').get(key)));
  const set = (key, value) => run(async db => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, key); await done(tx); });

  // الوضع السابق والجديد يُحفظان في عملية واحدة: إما كلاهما أو لا شيء
  const save = (next, prev) => run(async db => {
    const tx = db.transaction(['kv', 'snapshots'], 'readwrite'), s = tx.objectStore('snapshots');
    if (prev) {
      s.add({ at: Date.now(), data: prev });
      const keys = s.getAllKeys();
      keys.onsuccess = () => keys.result.slice(0, Math.max(0, keys.result.length - KEEP)).forEach(k => s.delete(k));
    }
    tx.objectStore('kv').put(next, 'data');
    await done(tx);
  });

  const snapshots = async () => (await run(db => ask(db.transaction('snapshots').objectStore('snapshots').getAll()))).reverse();

  const putPhotos = list => run(async db => {
    const tx = db.transaction('photos', 'readwrite'), s = tx.objectStore('photos');
    list.forEach(p => s.put({ type: p.type, buf: p.buf }, p.id));
    await done(tx);
  });
  const photo = id => run(db => ask(db.transaction('photos').objectStore('photos').get(id)));

  // تُحذف الصورة فقط إذا لم تعد مذكورة في البيانات ولا في أي نسخة سابقة
  async function sweep(data) {
    const used = new Set(L.photoIds(data));
    (await snapshots()).forEach(s => L.photoIds(s.data).forEach(p => used.add(p)));
    await run(async db => {
      const tx = db.transaction('photos', 'readwrite'), s = tx.objectStore('photos'), r = s.getAllKeys();
      r.onsuccess = () => r.result.filter(k => !used.has(k)).forEach(k => s.delete(k));
      await done(tx);
    });
  }

  return { open, get, set, save, snapshots, putPhotos, photo, sweep };
})();
