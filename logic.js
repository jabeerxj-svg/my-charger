// منطق البيانات فقط: لا واجهة ولا تخزين هنا، حتى يسهل اختباره
'use strict';
const L = (() => {
  const NAMES = {
    Oil: 'زيت المحرك والفلتر', AirFilter: 'فلتر هواء المحرك', CabinFilter: 'فلتر المكيف',
    SparkPlugs: 'البواجي', Coolant: 'سائل التبريد',
    Tires: 'الإطارات', Brakes: 'الفرامل', Battery: 'البطارية', Engine: 'المحرك',
    Transmission: 'ناقل الحركة', Suspension: 'نظام التعليق'
  };
  const STATUS = { Good: 'جيد', Attention: 'يحتاج متابعة', Replace: 'يحتاج تغيير قريبًا', Replaced: 'تم التغيير' };
  const CATS = { fuel: 'وقود', insurance: 'تأمين', wash: 'غسيل وعناية', fees: 'رسوم ومخالفات', parts: 'قطع وإكسسوارات', other: 'أخرى' };
  const DOCS = ['استمارة السيارة', 'التأمين', 'الفحص الدوري', 'رخصة القيادة'];

  const clone = x => JSON.parse(JSON.stringify(x));
  let seq = 0;
  const id = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => iso(new Date());

  // رقم اليوم (UTC) من تاريخ كامل صحيح، وإلا null
  function dayNo(t) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || '');
    if (!m) return null;
    const u = Date.UTC(+m[1], m[2] - 1, +m[3]), d = new Date(u);
    return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? u / 864e5 : null;
  }
  const fromDay = n => new Date(n * 864e5).toISOString().slice(0, 10);

  function addMonths(t, months) {
    const s = /^\d{4}-\d{2}$/.test(t || '') ? t + '-01' : t;
    if (dayNo(s) === null) return null;
    const [y, m, d] = s.split('-').map(Number);
    const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
  }

  // يقبل الأرقام العربية والفارسية وفواصل الآلاف. NaN إن لم يكن رقمًا
  function num(v) {
    const t = String(v ?? '')
      .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632)
      .replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776)
      .replace(/٫/g, '.').replace(/[,٬،\s]/g, '');
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  }

  function empty(mileage) {
    return {
      version: 3, mileage: mileage || 0, mileageLog: [],
      carPhoto: null,
      services: [['Oil', 7000], ['AirFilter', 20000], ['CabinFilter', 20000], ['SparkPlugs', 160000], ['Coolant', 160000]]
        .map(([code, km]) => ({ id: id(), code, name: NAMES[code], km, months: null, baseKm: null, baseDate: '' })),
      records: [], expenses: [],
      inspections: ['Tires', 'Brakes', 'Battery', 'Engine', 'Transmission', 'Suspension']
        .map(code => ({ id: id(), code, name: NAMES[code], entries: [] })),
      docs: DOCS.map(name => ({ id: id(), name, expires: '', notes: '', photos: [] })),
      original: null
    };
  }

  const isOld = d => !!d && Number(d.mileage) > 0 && Array.isArray(d.history) && Array.isArray(d.schedule) && Array.isArray(d.inspections);
  const isNew = d => !!d && d.version === 3 && Number(d.mileage) > 0 &&
    ['services', 'records', 'expenses', 'inspections', 'docs', 'mileageLog'].every(k => Array.isArray(d[k])) &&
    d.records.every(r => d.services.some(s => s.id === r.serviceId)) &&
    d.inspections.every(i => Array.isArray(i.entries));

  const pos = v => Number(v) > 0 ? Number(v) : null;

  // تحويل ملف MyChargerData.json. النص الأصلي يبقى محفوظًا كاملًا داخل original
  function migrate(old, raw) {
    if (!isOld(old)) throw new Error('الملف ليس نسخة صحيحة من My Charger');
    const d = empty(Math.round(Number(old.mileage)));
    d.original = raw || JSON.stringify(old);
    d.services = old.schedule.map(s => ({
      id: id(), code: s.service, name: NAMES[s.service] || String(s.service),
      km: pos(s.interval), months: null, baseKm: pos(s.lastMileage), baseDate: s.lastDate || ''
    }));
    const find = code => {
      let s = d.services.find(x => x.code === code);
      if (!s) {
        s = { id: id(), code, name: NAMES[code] || String(code), km: null, months: null, baseKm: null, baseDate: '' };
        d.services.push(s);
      }
      return s;
    };
    d.records = old.history.map(h => {
      const s = find(h.service);
      // السجل نفسه يكفي، فلا نكرر قيمة «آخر مرة» حتى يصح الحساب بعد التعديل أو الحذف
      if (s.baseKm && s.baseKm === Number(h.mileage)) { s.baseKm = null; s.baseDate = ''; }
      return {
        id: id(), serviceId: s.id, date: h.date || '', mileage: pos(h.mileage), product: h.product || '',
        shop: '', cost: Number(h.cost) || 0, notes: h.notes || '', photos: []
      };
    });
    d.inspections = old.inspections.map(i => ({
      id: id(), code: i.name, name: NAMES[i.name] || String(i.name),
      entries: i.status && i.status !== 'Unknown'
        ? [{ id: id(), date: i.date || '', mileage: pos(i.mileage), status: STATUS[i.status] ? i.status : 'Attention', notes: i.notes || (STATUS[i.status] ? '' : String(i.status)), photos: [] }]
        : i.notes ? [{ id: id(), date: i.date || '', mileage: pos(i.mileage), status: 'Attention', notes: i.notes, photos: [] }] : []
    }));
    const sum = a => a.reduce((t, x) => t + (Number(x.cost) || 0), 0);
    if (d.records.length !== old.history.length || d.inspections.length !== old.inspections.length ||
      d.services.length < old.schedule.length || Math.abs(sum(d.records) - sum(old.history)) > 0.001)
      throw new Error('النسخة لا تطابق الأصل، فلم يُحفظ شيء');
    return d;
  }

  // دمج نسخة في البيانات الحالية: لا يحذف شيئًا، ويتجاهل المكرر
  function merge(cur, inc) {
    const a = clone(cur), b = clone(inc), map = {};
    b.services.forEach(s => {
      const m = a.services.find(x => x.id === s.id || x.name === s.name);
      if (m) map[s.id] = m.id; else { a.services.push(s); map[s.id] = s.id; }
    });
    const add = (to, from, key) => from.forEach(x => {
      if (!to.some(y => y.id === x.id || key(y) === key(x))) to.push(x);
    });
    b.records.forEach(r => { r.serviceId = map[r.serviceId]; });
    add(a.records, b.records, r => [r.serviceId, r.date, r.mileage, r.cost].join('|'));
    add(a.expenses, b.expenses, e => [e.cat, e.date, e.amount, e.notes].join('|'));
    b.inspections.forEach(i => {
      const m = a.inspections.find(x => x.name === i.name);
      if (m) add(m.entries, i.entries, e => [e.date, e.mileage, e.status].join('|')); else a.inspections.push(i);
    });
    b.docs.forEach(x => {
      const m = a.docs.find(y => y.id === x.id || y.name === x.name);
      if (!m) a.docs.push(x);
      else if (!m.expires && !m.photos.length && !m.notes) Object.assign(m, x, { id: m.id });
    });
    add(a.mileageLog, b.mileageLog, x => x.date);
    a.mileage = Math.max(a.mileage, b.mileage);
    a.original = a.original || b.original;
    a.carPhoto = a.carPhoto || b.carPhoto || null;
    return a;
  }

  // كل قراءة عداد لها تاريخ كامل، من الأقدم للأحدث
  function points(d) {
    return [...d.records, ...d.mileageLog, ...d.inspections.flatMap(i => i.entries)]
      .map(x => ({ t: dayNo(x.date), k: Number(x.mileage) }))
      .filter(p => p.t !== null && p.k > 0).sort((a, b) => a.t - b.t || a.k - b.k);
  }

  // متوسط القيادة اليومي خلال آخر سنة. null إن لم تكف القراءات
  function perDay(d, now = today()) {
    const p = points(d).filter(x => x.t > dayNo(now) - 365 && x.t <= dayNo(now));
    if (p.length < 2) return null;
    const a = p[0], b = p[p.length - 1];
    return b.t - a.t >= 7 && b.k > a.k ? (b.k - a.k) / (b.t - a.t) : null;
  }

  function last(d, s) {
    const all = d.records.filter(r => r.serviceId === s.id).map(r => ({ km: r.mileage, date: r.date }));
    if (s.baseKm || s.baseDate) all.push({ km: s.baseKm, date: s.baseDate });
    const km = Math.max(0, ...all.map(x => x.km || 0)) || null;
    const dates = all.map(x => x.date).filter(x => /^\d{4}-\d{2}(-\d{2})?$/.test(x || '')).sort();
    return { km, date: dates.pop() || '' };
  }

  // حالة خدمة: بالكيلومتر أو بالمدة، أيهما أقرب
  function due(d, s, now = today()) {
    const l = last(d, s), rate = perDay(d, now), n = dayNo(now), c = [];
    if (s.km && l.km) {
      const left = l.km + s.km - d.mileage;
      c.push({ kind: 'km', left, total: s.km, frac: left / s.km, at: l.km + s.km, days: left <= 0 ? 0 : rate ? Math.ceil(left / rate) : null });
    }
    if (s.months && l.date) {
      const at = addMonths(l.date, s.months), from = dayNo(addMonths(l.date, 0));
      if (at) {
        const left = dayNo(at) - n, total = dayNo(at) - from;
        c.push({ kind: 'time', left, total, frac: left / total, at, days: Math.max(0, left) });
      }
    }
    if (!c.length) return { service: s, last: l, state: 'missing', main: null };
    const known = c.every(x => x.days !== null);
    c.sort((a, b) => (a.left <= 0 ? 0 : 1) - (b.left <= 0 ? 0 : 1) || (known ? a.days - b.days || a.frac - b.frac : a.frac - b.frac));
    const m = c[0];
    const soon = m.kind === 'km' ? m.left <= Math.min(3000, m.total * 0.35) : m.left <= Math.min(45, m.total * 0.35);
    return { service: s, last: l, main: m, other: c[1] || null, state: m.left <= 0 ? 'due' : soon ? 'soon' : 'good', date: m.days === null ? null : fromDay(n + m.days) };
  }

  function plan(d, now = today()) {
    const rank = { due: 0, soon: 1, good: 2, missing: 3 };
    return d.services.map(s => due(d, s, now)).sort((a, b) =>
      rank[a.state] - rank[b.state] || (a.main && b.main ? a.main.frac - b.main.frac : 0));
  }

  function setMileage(d, km, now = today()) {
    km = Math.round(km);
    if (!(km > 0 && km <= 2000000)) throw new Error('رقم الممشى غير صحيح');
    d.mileage = km;
    // عند تصحيح الرقم للأسفل تُستبعد القراءات الأعلى حتى لا تفسد المعدل
    d.mileageLog = d.mileageLog.filter(x => x.date !== now && x.mileage <= km);
    d.mileageLog.push({ date: now, mileage: km });
  }

  function costs(d) {
    return [
      ...d.records.filter(r => r.cost > 0).map(r => ({ id: r.id, kind: 'record', cat: 'صيانة', name: (d.services.find(s => s.id === r.serviceId) || {}).name || 'صيانة', date: r.date, amount: r.cost, notes: r.notes })),
      ...d.expenses.map(e => ({ id: e.id, kind: 'expense', cat: CATS[e.cat] || CATS.other, name: CATS[e.cat] || CATS.other, date: e.date, amount: e.amount, notes: e.notes }))
    ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  function year(d, y) {
    const list = costs(d).filter(c => (c.date || '').startsWith(y + '-')), months = Array(12).fill(0), cats = {};
    list.forEach(c => {
      const m = Number(c.date.slice(5, 7));
      if (m >= 1 && m <= 12) months[m - 1] += c.amount;
      cats[c.cat] = (cats[c.cat] || 0) + c.amount;
    });
    return { list, months, total: list.reduce((t, c) => t + c.amount, 0), cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
  }

  // تكلفة الكيلومتر بين أول وآخر قراءة مؤرخة. null إذا كانت المسافة أقل من 500 كم
  function perKm(d) {
    const p = points(d);
    if (p.length < 2) return null;
    const a = p[0], b = p[p.length - 1], km = b.k - a.k;
    if (km < 500) return null;
    const sum = costs(d).reduce((t, c) => { const n = dayNo(c.date); return n !== null && n >= a.t && n <= b.t ? t + c.amount : t; }, 0);
    return sum ? sum / km : null;
  }

  function csv(d) {
    const q = v => { let t = String(v ?? ''); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    return '\ufeff' + [['التاريخ', 'التصنيف', 'البند', 'المبلغ', 'ملاحظات'], ...costs(d).map(c => [c.date, c.cat, c.name, c.amount, c.notes])]
      .map(r => r.map(q).join(',')).join('\r\n');
  }

  function ics(uid, title, date, text, before) {
    const e = t => String(t).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
    const d = date.replace(/-/g, ''), next = fromDay(dayNo(date) + 1).replace(/-/g, '');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//My Charger//AR', 'BEGIN:VEVENT', 'UID:' + uid + '@mycharger',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + next,
      'SUMMARY:' + e(title), 'DESCRIPTION:' + e(text), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(title),
      'TRIGGER:-P' + before + 'D', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  }

  const photoIds = d => [...(d.carPhoto ? [{ photos: [d.carPhoto] }] : []), ...d.records, ...d.expenses, ...d.docs, ...d.inspections.flatMap(i => i.entries)].flatMap(x => x.photos || []);

  return { NAMES, STATUS, CATS, clone, id, today, dayNo, fromDay, addMonths, num, empty, isOld, isNew, migrate, merge, points, perDay, last, due, plan, setMileage, costs, year, perKm, csv, ics, photoIds };
})();
