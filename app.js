// الواجهة
'use strict';
const TOAST = document.getElementById('toast'); // مرجع ثابت لأنه ينتقل بين النوافذ
const $ = id => id === 'toast' ? TOAST : document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: d });
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ICON = {
  car: '<path d="M3 16v-4l3-5h11l4 5v4H3zM3 12h18"/><circle cx="7.500" cy="17" r="2"/><circle cx="16.500" cy="17" r="2"/>',
  wrench: '<path d="M14 7a4 4 0 0 1 6-3l-3 3 1 2 2 1 2-3a4 4 0 0 1-6 5l-8 8-3-3 8-8z"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
  file: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>'
};
const svg = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

let data = null, tab = 'home', seg = 'next', yr = L.today().slice(0, 4), month = null, form = null, urls = new Map(), meta = {};

// ---------- تنسيق ----------
function dateText(t) {
  if (L.dayNo(t) === null) { const m = /^(\d{4})-(\d{2})$/.exec(t || ''); return m && MONTHS[m[2] - 1] ? MONTHS[m[2] - 1] + ' ' + m[1] : t || 'بلا تاريخ'; }
  const [y, m, d] = t.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1] + (String(y) === L.today().slice(0, 4) ? '' : ' ' + y);
}
const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : fmt(n) + ' ' + (n % 100 >= 3 && n % 100 <= 10 ? few : many);
const days = n => plural(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');
const span = n => n < 60 ? days(n) : plural(Math.round(n / 30.4), 'شهر واحد', 'شهران', 'أشهر', 'شهرًا');
function left(x) {
  if (!x.main) return !x.service.km && !x.service.months ? 'حدد فترة التغيير' : 'سجّل آخر تغيير';
  const v = Math.abs(x.main.left), t = x.main.kind === 'km' ? fmt(v) + ' كم' : span(v);
  return x.main.left < 0 ? 'متأخر ' + t : x.main.left === 0 ? 'مستحق الآن' : t;
}
const COLOR = { due: 'red', soon: 'warn', good: '', missing: 's' };
const STATUS_COLOR = { Good: 'ok', Replaced: 'ok', Attention: 'warn', Replace: 'red' };

// ---------- الحفظ ----------
function toast(text, undo) {
  const t = $('toast');
  t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-act="undo">تراجع</button>' : ''}`;
  t.hidden = false;
  // عنصر داخل النافذة المفتوحة حتى لا يختفي خلفها
  ($('sheet').open ? $('sheet') : document.body).append(t);
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3500);
}
let undoData = null;
async function commit(change, text) {
  const prev = data, next = L.clone(data);
  change(next);
  if (!L.isNew(next)) throw new Error('البيانات غير صالحة، ولم يُحفظ شيء');
  await Store.save(next, prev);
  data = next; undoData = prev;
  meta.changes = (meta.changes || 0) + 1;
  Store.set('meta', meta).catch(() => {});
  render();
  if (text) toast(text, true);
}
async function guard(fn) {
  try { await fn(); } catch (e) {
    console.error(e);
    const t = 'لم تكتمل العملية: ' + (e && e.message || e), box = $('sheet').open && $('sheet').querySelector('.err');
    if (box) { box.textContent = t; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); } else toast(t);
  }
}

// ---------- العدادات ----------
const pt = (a, r, c) => [c + r * Math.cos(a * Math.PI / 180), c + r * Math.sin(a * Math.PI / 180)].map(v => v.toFixed(1)).join(' ');
function gauge(x) {
  const m = x && x.main, km = m && m.kind === 'km', unit = km ? 1000 : 30.4, total = m ? m.total / unit : 7;
  const step = [0.25, 0.5, 1, 2, 3, 5, 10, 20, 25, 50].find(s => total / s <= 8.01) || Math.ceil(total / 8);
  const at = v => 135 + 270 * v / total, frac = m ? Math.max(0, Math.min(1, m.frac)) : 0;
  const zone = m ? km ? Math.min(3000, m.total * 0.35) / unit : Math.min(45, m.total * 0.35) / unit : 0;
  let t = '';
  for (let i = 0; i * step / 4 <= total + 1e-6; i++) {
    const v = i * step / 4, big = i % 4 === 0;
    t += `<path d="M${pt(at(v), big ? 96 : 103, 130)}L${pt(at(v), 112, 130)}" stroke="${v <= zone ? '#ff4356' : '#fff'}" stroke-width="${big ? 3.5 : 1.5}"/>`;
    if (big) { const [a, b] = pt(at(v), 81, 130).split(' '); t += `<text x="${a}" y="${+b + 5}" text-anchor="middle" fill="#d5d8dd" font-weight="600" font-size="15">${fmt(v, 2)}</text>`; }
  }
  const a = 135 + 270 * frac, name = x ? x.service.name : '';
  const big = m ? fmt(km ? Math.abs(m.left) : Math.abs(m.left)) : '—';
  const under = !m ? 'سجّل أول صيانة' : (km ? 'كم' : Math.abs(m.left) > 10 || Math.abs(m.left) < 3 ? 'يومًا' : 'أيام') + (m.left < 0 ? ' تأخير' : ' متبقية');
  return `<svg class="gauge" viewBox="0 0 260 256" role="img" aria-label="${esc(m ? name + ': ' + left(x) : 'لا توجد خدمة محسوبة')}">
  <defs><radialGradient id="face" cy=".35"><stop stop-color="#33373e"/><stop offset="1" stop-color="#0c0d0f"/></radialGradient></defs>
  <circle cx="130" cy="130" r="122" fill="url(#face)" stroke="#8b929e" stroke-width="2.500"/>${t}
  <path d="M${pt(a - 90, 5, 130)}L${pt(a, 94, 130)}L${pt(a + 90, 5, 130)}Z" fill="#ff4356"/><circle cx="130" cy="130" r="13" fill="#3b3f47" stroke="#8b929e" stroke-width="2"/>
  <text x="130" y="184" text-anchor="middle" fill="#fff" font-weight="700" font-size="30">${big}</text>
  <text x="130" y="205" text-anchor="middle" fill="#d5d8dd" font-size="14">${under}</text>
  <text x="130" y="226" text-anchor="middle" fill="#b9bec7" font-size="13">${m ? km ? 'ألف كم' : 'شهر' : ''}</text></svg>`;
}
function ring(x) {
  const len = 2 * Math.PI * 24 * .75, f = x.main ? Math.max(0, Math.min(1, x.main.frac)) : 0, c = x.state === 'due' || x.state === 'soon' ? '#ff4356' : '#fff';
  return `<svg viewBox="0 0 62 62" aria-hidden="true"><g transform="rotate(135 31 31)" fill="none" stroke-width="6"><circle cx="31" cy="31" r="24" stroke="#ffffff38" stroke-dasharray="${len} 999"/>${f ? `<circle cx="31" cy="31" r="24" stroke="${c}" stroke-dasharray="${len * f} 999"/>` : ''}</g><text x="31" y="36" text-anchor="middle" fill="#fff" font-weight="600" font-size="14">${x.main ? Math.round(f * 100) + '%' : '—'}</text></svg>`;
}

// ---------- الشاشات ----------
const docDue = () => data.docs.filter(d => L.dayNo(d.expires) !== null)
  .map(d => ({ d, n: L.dayNo(d.expires) - L.dayNo(L.today()) })).sort((a, b) => a.n - b.n);
const docText = n => n < 0 ? 'منتهية منذ ' + (n === -2 ? 'يومين' : days(-n)) : n === 0 ? 'تنتهي اليوم' : 'بعد ' + (n === 2 ? 'يومين' : days(n));
const docColor = n => n <= 0 ? 'red' : n <= 30 ? 'warn' : '';

const VIEW = {
  home() {
    const p = L.plan(data), top = p[0] && p[0].main ? p[0] : null, doc = docDue()[0], cost = L.perKm(data);
    const now = L.today(), y = L.year(data, now.slice(0, 4)), rest = p.filter(x => x !== top).slice(0, 3);
    const stale = (meta.changes || 0) > 0 && (!meta.backup || Date.now() - meta.backup > 14 * 864e5);
    const head = `<div class="r"><h1>تشارجر GT</h1><span class="${top ? COLOR[top.state] : 's'}">${top ? { due: 'مستحق الآن', soon: 'قريب', good: 'جيد' }[top.state] : ''}</span></div>`;
    return `${data.carPhoto ? `<div class="car">${head}<button data-act="car" aria-label="تغيير صورة السيارة"><img data-ph="${esc(data.carPhoto)}" alt="صورة سيارتك"></button></div>` : head + '<button class="addcar" data-act="pickCar">أضف صورة سيارتك</button>'}${gauge(top)}
    <div style="text-align:center;margin:6px 0 12px"><b>${top ? esc(top.service.name) : 'لا توجد خدمة محسوبة'}</b><div class="s">${top ? top.state === 'due' ? 'حان موعدها' : top.date ? 'نحو ' + dateText(top.date) : 'حدّث الممشى كل أسبوع ليظهر التاريخ المتوقع' : 'أضف صيانة ليبدأ العداد'}</div></div>
    <button class="odo" data-act="mileage" aria-label="الممشى ${fmt(data.mileage)} كم، اضغط للتحديث">${String(data.mileage).padStart(6, '0').split('').map(c => `<span>${c}</span>`).join('')}</button>
    <div class="tell"><button data-act="tab" data-v="docs"><b class="${doc ? docColor(doc.n) : ''}">${doc ? fmt(Math.max(0, doc.n)) : '—'}</b>${doc ? (doc.n < 0 ? 'منتهية: ' : 'يومًا: ') + esc(doc.d.name) : 'أضف الوثائق'}</button>
    <button data-act="tab" data-v="money"><b>${cost ? fmt(cost, 2) : '—'}</b>ر.س لكل كم</button>
    <button data-act="tab" data-v="money"><b>${fmt(y.months[now.slice(5, 7) - 1])}</b>ر.س هذا الشهر</button></div>
    <button class="main" data-act="mileage">تحديث الممشى</button>
    <div style="margin-top:8px">${rest.map(x => `<button class="li" data-act="service" data-id="${x.service.id}"><span class="g">${esc(x.service.name)}</span><span class="e ${COLOR[x.state]}">${left(x)}</span></button>`).join('')}</div>
    ${stale ? `<div class="note"><p>${meta.backup ? 'مرّ أكثر من أسبوعين على آخر نسخة احتياطية.' : 'بياناتك على هذا الهاتف فقط. احفظ نسخة احتياطية.'}</p><button class="line" data-act="backup">حفظ نسخة الآن</button></div>` : ''}`;
  },
  service() {
    const segs = [['next', 'القادم'], ['log', 'السجل'], ['check', 'الفحوصات']];
    let body = '';
    if (seg === 'next') body = L.plan(data).map(x => `<button class="li" data-act="service" data-id="${x.service.id}">${ring(x)}<span class="g"><b>${esc(x.service.name)}</b><span class="s">${x.date && x.state !== 'due' ? 'نحو ' + dateText(x.date) : x.last.km ? 'آخر مرة ' + fmt(x.last.km) + ' كم' : x.last.date ? 'آخر مرة ' + dateText(x.last.date) : 'لا يوجد سجل'}</span></span><span class="e ${COLOR[x.state]}">${left(x)}</span></button>`).join('') +
      '<div class="stack"><button class="main" data-act="addRecord">إضافة صيانة</button><button class="line" data-act="addService">إضافة خدمة للخطة</button></div>';
    if (seg === 'log') {
      const list = [...data.records].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.mileage || 0) - (a.mileage || 0));
      body = (list.map(r => `<button class="li" data-act="record" data-id="${r.id}"><span class="g"><b>${esc(nameOf(r.serviceId))}</b><span class="s">${esc(dateText(r.date))}${r.mileage ? '، ' + fmt(r.mileage) + ' كم' : ''}${r.product ? '<br>' + esc(r.product) : ''}${r.photos.length ? '<br>صور مرفقة: ' + r.photos.length : ''}</span></span><span class="e">${r.cost ? fmt(r.cost, 2) + ' ر.س' : ''}</span></button>`).join('') || '<p class="s" style="padding:18px 0">لا يوجد سجل بعد. أضف أول صيانة مع فاتورتها.</p>') +
        '<div class="stack"><button class="main" data-act="addRecord">إضافة صيانة</button></div>';
    }
    if (seg === 'check') body = data.inspections.map(i => {
      const e = lastEntry(i);
      return `<button class="li" data-act="inspection" data-id="${i.id}"><span class="dot ${e ? STATUS_COLOR[e.status] : 's'}"></span><span class="g"><b>${esc(i.name)}</b><span class="s">${e ? esc(dateText(e.date)) + (e.mileage ? '، ' + fmt(e.mileage) + ' كم' : '') : 'لم يُفحص بعد'}</span></span><span class="e ${e ? STATUS_COLOR[e.status] : 's'}">${e ? L.STATUS[e.status] : 'فحص'}</span></button>`;
    }).join('');
    return `<h1>الصيانة</h1><div class="seg">${segs.map(([k, t]) => `<button data-act="seg" data-v="${k}" aria-pressed="${seg === k}">${t}</button>`).join('')}</div>${body}`;
  },
  money() {
    const y = L.year(data, yr), max = Math.max(...y.months, 1), cost = L.perKm(data);
    const list = month === null ? y.list : y.list.filter(c => Number(c.date.slice(5, 7)) === month + 1);
    return `<div class="r"><h1>المصاريف</h1><div class="r" style="gap:0"><button data-act="year" data-v="-1" aria-label="السنة السابقة">‹</button><b class="n">${yr}</b><button data-act="year" data-v="1" aria-label="السنة التالية" ${yr >= L.today().slice(0, 4) ? 'disabled' : ''}>›</button></div></div>
    <div class="r" style="align-items:end;margin-top:8px"><div><div class="big">${fmt(month === null ? y.total : y.months[month])}</div><div class="s">ر.س في ${month === null ? 'السنة' : MONTHS[month]}</div></div><div style="text-align:end"><b class="n" style="font-size:22px">${cost ? fmt(cost, 2) : '—'}</b><div class="s">ر.س لكل كم</div></div></div>
    <div class="cols">${y.months.map((v, i) => `<button data-act="month" data-v="${i}" aria-pressed="${month === i}" aria-label="${MONTHS[i]} ${fmt(v)} ريال"><i style="height:${v / max * 112}px"></i>${i + 1}</button>`).join('')}</div>
    ${month === null ? y.cats.map(([n, v]) => `<div style="padding:6px 0"><div class="r"><span>${esc(n)}</span><b class="n">${fmt(v)}</b></div><div class="bar"><i style="width:${v / y.cats[0][1] * 100}%"></i></div></div>`).join('') : ''}
    <div class="stack"><button class="main" data-act="addExpense">إضافة مصروف</button></div>
    <h2>العمليات</h2>${list.map(c => `<button class="li" data-act="${c.kind}" data-id="${c.id}"><span class="g"><b>${esc(c.name)}</b><span class="s">${esc(dateText(c.date))}${c.notes ? '<br>' + esc(c.notes) : ''}</span></span><span class="e n">${fmt(c.amount, 2)} ر.س</span></button>`).join('') || '<p class="s" style="padding:14px 0">لا توجد مصاريف في هذه الفترة. تكلفة الصيانة تظهر هنا تلقائيًا.</p>'}
    ${L.costs(data).length ? '<div class="stack"><button class="line" data-act="csv">تصدير جدول CSV</button></div>' : ''}`;
  },
  docs() {
    return `<h1>الوثائق</h1><div style="margin-top:8px">${data.docs.map(d => {
      const n = L.dayNo(d.expires) === null ? null : L.dayNo(d.expires) - L.dayNo(L.today());
      return `<button class="li" data-act="doc" data-id="${d.id}"><span class="g"><b>${esc(d.name)}</b><span class="s">${n === null ? 'أضف تاريخ الانتهاء' : dateText(d.expires)}${d.photos.length ? '، مع صورة' : ''}</span></span><span class="e ${n === null ? 's' : docColor(n)}">${n === null ? '' : docText(n)}</span></button>`;
    }).join('')}</div><div class="stack"><button class="line" data-act="addDoc">إضافة وثيقة</button></div>
    <h2>بياناتك</h2><p class="s">محفوظة على هذا الهاتف فقط. حذف أيقونة التطبيق قد يحذفها، فاحتفظ بنسخة في iCloud Drive.</p>
    <p class="s">${meta.backup ? 'آخر نسخة احتياطية: ' + dateText(localDay(meta.backup)) : 'لم تُحفظ أي نسخة احتياطية بعد.'}</p>
    <div class="stack"><button class="main" data-act="backup">حفظ نسخة احتياطية</button><button class="line" data-act="importSheet">استعادة أو نقل بيانات</button><button class="line" data-act="history">الرجوع إلى وضع سابق</button></div>`;
  }
};
const nameOf = id => (data.services.find(s => s.id === id) || {}).name || 'خدمة محذوفة';
const lastEntry = i => [...i.entries].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.mileage || 0) - (a.mileage || 0))[0];
const localDay = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

function render(top) {
  $('nav').hidden = !data;
  if (!data) { welcome(); return; }
  $('view').innerHTML = VIEW[tab]();
  $('nav').innerHTML = [['home', 'car', 'سيارتي'], ['service', 'wrench', 'الصيانة'], ['money', 'money', 'المصاريف'], ['docs', 'file', 'الوثائق']]
    .map(([k, i, t]) => `<button data-act="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}>${svg(i)}${t}</button>`).join('');
  for (const im of $('view').querySelectorAll('[data-ph]')) {
    if (urls.has(im.dataset.ph)) im.src = urls.get(im.dataset.ph);
    else photoUrl(im.dataset.ph).then(u => { if (u) im.src = u; }).catch(console.error);
  }
  if (top) scrollTo(0, 0);
}
function welcome() {
  $('view').innerHTML = `<h1>تشارجر GT</h1><p class="s">سجل سيارتك على هاتفك فقط</p>${gauge(null)}
  <p>في نسختك الحالية اضغط «نسخ احتياطي»، ثم عد إلى هنا. نسختك الحالية لن تتغير.</p>
  <div class="stack"><button class="main" data-act="importSheet">نقل بياناتي الحالية</button><button class="line" data-act="fresh">البدء بسجل جديد</button></div>`;
}

// ---------- الصور ----------
async function photoUrl(id) {
  if (!urls.has(id)) {
    const p = await Store.photo(id);
    if (!p) return null;
    urls.set(id, URL.createObjectURL(new Blob([p.buf], { type: p.type })));
  }
  return urls.get(id);
}
function shrink(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image(), bad = () => { URL.revokeObjectURL(u); no(new Error('تعذرت قراءة الصورة')); };
    im.onerror = bad;
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(b) : bad(), 'image/jpeg', 0.75);
    };
    im.src = u;
  });
}
async function drawPhotos() {
  const box = $('sheet').querySelector('.ph');
  if (!box || !form) return;
  box.innerHTML = form.photos.map(id => `<div><button type="button" data-act="viewPhoto" data-id="${id}" aria-label="عرض الصورة"><img data-ph="${id}" alt=""></button><button type="button" class="x" data-act="dropPhoto" data-id="${id}" aria-label="إزالة الصورة"></button></div>`).join('') + '<button type="button" class="add" data-act="pickPhoto">إضافة</button>';
  for (const im of box.querySelectorAll('[data-ph]')) { const u = await photoUrl(im.dataset.ph); if (u) im.src = u; else im.alt = 'الصورة غير موجودة'; }
}

// ---------- النماذج ----------
// field: [key, label, type, value, extra]
function openForm(o) {
  form = { ...o, photos: [...(o.photos || [])], dirty: false, warned: false };
  const field = ([k, label, type, v, x]) => {
    if (type === 'select') return `<label>${label}<select name="${k}">${x.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
    if (type === 'area') return `<label>${label}<textarea name="${k}">${esc(v)}</textarea></label>`;
    const mode = type === 'int' ? 'inputmode="numeric"' : type === 'dec' ? 'inputmode="decimal"' : '';
    return `<label>${label}<input name="${k}" type="${type === 'date' ? 'date' : 'text'}" ${mode} class="${x === 'huge' ? 'huge' : ''}" autocomplete="off" value="${esc(v)}"></label>`;
  };
  $('sheet').innerHTML = `<div class="hd"><h1>${esc(o.title)}</h1><button data-act="close">إلغاء</button></div><form novalidate>${o.intro || ''}${o.fields.map(f => Array.isArray(f[0]) ? `<div class="two">${f.map(field).join('')}</div>` : field(f)).join('')}
  ${o.photos ? '<label>الصور</label><div class="ph"></div>' : ''}<p class="err" role="alert" hidden></p><div class="stack"><button class="main" type="submit">${esc(o.submit || 'حفظ')}</button>${(o.extra || []).map(([a, t]) => `<button type="button" class="line" data-act="${a}">${t}</button>`).join('')}${o.remove ? '<button type="button" class="del" data-act="remove">حذف</button>' : ''}</div>${o.after || ''}</form>`;
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
  if (o.photos) drawPhotos();
}
function openInfo(title, html) {
  form = null;
  $('sheet').innerHTML = `<div class="hd"><h1>${esc(title)}</h1><button data-act="close">إغلاق</button></div><div class="in">${html}<p class="err" role="alert" hidden></p></div>`;
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}
function closeSheet() { form = null; if ($('sheet').open) $('sheet').close(); document.body.append($('toast')); }
function tryClose() {
  if (form && form.dirty && !form.warned) { form.warned = true; const b = $('sheet').querySelector('.hd button'); b.textContent = 'تجاهل التغييرات؟'; b.className = 'red'; return; }
  closeSheet();
}
const val = k => String($('sheet').querySelector(`[name="${k}"]`).value).trim();
// رقم اختياري أو مطلوب، برسالة واضحة
function number(k, label, need) {
  const t = val(k);
  if (!t && !need) return null;
  const n = L.num(t);
  if (Number.isNaN(n) || (need && n <= 0)) throw new Error(label + ': أدخل رقمًا صحيحًا');
  return n;
}
function date(k, future) {
  const t = val(k);
  if (L.dayNo(t) === null) throw new Error('اختر تاريخًا صحيحًا');
  if (!future && t > L.today()) throw new Error('التاريخ في المستقبل');
  return t;
}
const km = (k, need) => { const n = number(k, 'الممشى', need); if (n > 2000000) throw new Error('الممشى أكبر من المعقول'); return n === null ? null : Math.round(n); };
// يحذر مرة واحدة من رقم غير معتاد، ثم يقبله عند التأكيد
function confirmOnce(key, text) { if (form.sure !== key) { form.sure = key; throw new Error(text + ' اضغط حفظ مرة أخرى للتأكيد.'); } }

function recordForm(r, serviceId) {
  const prev = !r && data.records.filter(x => x.serviceId === serviceId).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  openForm({
    title: r ? 'تعديل الصيانة' : 'إضافة صيانة', photos: r ? r.photos : [],
    fields: [['service', 'الخدمة', 'select', r ? r.serviceId : serviceId || data.services[0].id, data.services.map(s => [s.id, s.name])],
      [['date', 'التاريخ', 'date', r ? r.date : L.today()], ['mileage', 'الممشى', 'int', r ? r.mileage ?? '' : data.mileage]],
      ['product', 'القطعة أو الزيت', 'text', r ? r.product : prev ? prev.product : ''],
      [['cost', 'التكلفة بالريال', 'dec', r ? r.cost || '' : ''], ['shop', 'الورشة', 'text', r ? r.shop : prev ? prev.shop : '']],
      ['notes', 'ملاحظات', 'area', r ? r.notes : '']],
    save: async () => {
      const x = { id: r ? r.id : L.id(), serviceId: val('service'), date: date('date'), mileage: km('mileage', true), product: val('product'), shop: val('shop'), cost: number('cost', 'التكلفة') || 0, notes: val('notes'), photos: form.photos };
      if (x.mileage > data.mileage + 20000) confirmOnce('m' + x.mileage, 'الممشى أعلى من الحالي بمقدار ' + fmt(x.mileage - data.mileage) + ' كم.');
      await commit(d => {
        if (r) d.records[d.records.findIndex(y => y.id === r.id)] = x; else d.records.push(x);
        if (x.mileage > d.mileage) d.mileage = x.mileage;
      }, r ? 'حُفظ التعديل' : 'أُضيفت الصيانة');
    },
    remove: r && (() => commit(d => { d.records = d.records.filter(y => y.id !== r.id); }, 'حُذفت الصيانة'))
  });
}
function serviceForm(s) {
  const l = s ? L.last(data, s) : {}, used = s && data.records.some(r => r.serviceId === s.id), x = s && L.due(data, s);
  openForm({
    title: s ? s.name : 'خدمة جديدة',
    intro: s ? `<div class="note" style="margin-top:6px"><div class="r"><span>${x.main ? 'المتبقي' : 'الحالة'}</span><b class="${COLOR[x.state]}">${left(x)}</b></div>${x.date && x.state !== 'due' ? `<div class="r"><span>الموعد المتوقع</span><b>${dateText(x.date)}</b></div>` : ''}<div class="r"><span>آخر مرة</span><b>${l.km ? fmt(l.km) + ' كم' : ''}${l.km && l.date ? '، ' : ''}${l.date ? esc(dateText(l.date)) : ''}${!l.km && !l.date ? 'غير مسجل' : ''}</b></div></div>
    <div class="stack"><button type="button" class="main" data-act="addRecord" data-id="${s.id}">تسجيل تغيير</button>${x.date && x.state !== 'due' ? `<button type="button" class="line" data-act="calService" data-id="${s.id}">إضافة الموعد إلى التقويم</button>` : ''}</div><h2>الفترة</h2>` : '',
    fields: [['name', 'الاسم', 'text', s ? s.name : ''],
      [['km', 'كل كم', 'int', s ? s.km ?? '' : ''], ['months', 'أو كل شهر', 'int', s ? s.months ?? '' : '']],
      ...(used ? [] : [[['baseKm', 'آخر تغيير عند (كم)', 'int', s ? s.baseKm ?? '' : ''], ['baseDate', 'تاريخ آخر تغيير', 'date', s ? L.dayNo(s.baseDate) === null && s.baseDate ? s.baseDate + '-01' : s.baseDate : '']]])],
    after: '<p class="s" style="margin-top:14px">يُحسب الموعد بأيهما يأتي أولًا. راجع الفترات في دليل السيارة.</p>',
    save: async () => {
      const name = val('name'), k = number('km', 'المسافة'), m = number('months', 'المدة');
      if (!name) throw new Error('اكتب اسم الخدمة');
      if (data.services.some(y => y.name === name && (!s || y.id !== s.id))) throw new Error('توجد خدمة بهذا الاسم');
      if (!k && !m) throw new Error('حدد المسافة أو المدة');
      if (m && (m > 240 || m % 1)) throw new Error('المدة بالأشهر: رقم صحيح حتى 240');
      const base = used ? { baseKm: s.baseKm, baseDate: s.baseDate } : { baseKm: km('baseKm') || null, baseDate: val('baseDate') };
      if (base.baseKm > data.mileage) throw new Error('آخر تغيير أعلى من الممشى الحالي');
      if (base.baseDate && base.baseDate > L.today()) throw new Error('التاريخ في المستقبل');
      const n = { id: s ? s.id : L.id(), code: s ? s.code : '', name, km: k ? Math.round(k) : null, months: m || null, ...base };
      await commit(d => { if (s) d.services[d.services.findIndex(y => y.id === s.id)] = n; else d.services.push(n); }, 'حُفظت الخدمة');
    },
    remove: s && !used && data.services.length > 1 && (() => commit(d => { d.services = d.services.filter(y => y.id !== s.id); }, 'حُذفت الخدمة'))
  });
}
function expenseForm(e) {
  openForm({
    title: e ? 'تعديل المصروف' : 'إضافة مصروف', photos: e ? e.photos : [],
    fields: [['cat', 'التصنيف', 'select', e ? e.cat : meta.cat || 'fuel', Object.entries(L.CATS)], [['amount', 'المبلغ بالريال', 'dec', e ? e.amount : ''], ['date', 'التاريخ', 'date', e ? e.date : L.today()]], ['notes', 'ملاحظات', 'text', e ? e.notes : '']],
    after: '<p class="s" style="margin-top:14px">سجّل تكلفة الصيانة من شاشة الصيانة، وستظهر هنا تلقائيًا.</p>',
    save: async () => {
      const x = { id: e ? e.id : L.id(), cat: val('cat'), amount: number('amount', 'المبلغ', true), date: date('date'), notes: val('notes'), photos: form.photos };
      meta.cat = x.cat;
      await commit(d => { if (e) d.expenses[d.expenses.findIndex(y => y.id === e.id)] = x; else d.expenses.push(x); }, e ? 'حُفظ التعديل' : 'أُضيف المصروف');
    },
    remove: e && (() => commit(d => { d.expenses = d.expenses.filter(y => y.id !== e.id); }, 'حُذف المصروف'))
  });
}
function checkForm(i, e) {
  const old = [...i.entries].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  openForm({
    title: (e ? 'تعديل فحص ' : 'فحص ') + i.name, photos: e ? e.photos : [],
    fields: [['status', 'الحالة', 'select', e ? e.status : 'Good', Object.entries(L.STATUS)], [['date', 'التاريخ', 'date', e ? e.date : L.today()], ['mileage', 'الممشى', 'int', e ? e.mileage ?? '' : data.mileage]], ['notes', 'ملاحظات أو قياس', 'area', e ? e.notes : '']],
    after: !e && old.length ? `<h2>الفحوصات السابقة</h2>${old.map(x => `<button type="button" class="li" data-act="entry" data-id="${i.id}" data-v="${x.id}"><span class="g"><b class="${STATUS_COLOR[x.status]}">${L.STATUS[x.status]}</b><span class="s">${esc(dateText(x.date))}${x.mileage ? '، ' + fmt(x.mileage) + ' كم' : ''}${x.notes ? '<br>' + esc(x.notes) : ''}</span></span></button>`).join('')}` : '',
    save: async () => {
      const x = { id: e ? e.id : L.id(), status: val('status'), date: date('date'), mileage: km('mileage', true), notes: val('notes'), photos: form.photos };
      if (x.mileage > data.mileage + 20000) confirmOnce('m' + x.mileage, 'الممشى أعلى من الحالي بمقدار ' + fmt(x.mileage - data.mileage) + ' كم.');
      await commit(d => {
        const t = d.inspections.find(y => y.id === i.id);
        if (e) t.entries[t.entries.findIndex(y => y.id === e.id)] = x; else t.entries.push(x);
        if (x.mileage > d.mileage) d.mileage = x.mileage;
      }, 'حُفظ الفحص');
    },
    remove: e && (() => commit(d => { const t = d.inspections.find(y => y.id === i.id); t.entries = t.entries.filter(y => y.id !== e.id); }, 'حُذف الفحص'))
  });
}
function docForm(x) {
  openForm({
    title: x ? x.name : 'وثيقة جديدة', photos: x ? x.photos : [],
    fields: [['name', 'الاسم', 'text', x ? x.name : ''], ['expires', 'تاريخ الانتهاء (ميلادي)', 'date', x ? x.expires : ''], ['notes', 'ملاحظات', 'area', x ? x.notes : '']],
    extra: x && L.dayNo(x.expires) >= L.dayNo(L.today()) && L.dayNo(x.expires) !== null ? [['calDoc', 'إضافة الموعد إلى التقويم']] : [], ref: x,
    save: async () => {
      if (!val('name')) throw new Error('اكتب اسم الوثيقة');
      const n = { id: x ? x.id : L.id(), name: val('name'), expires: val('expires') ? date('expires', true) : '', notes: val('notes'), photos: form.photos };
      await commit(d => { if (x) d.docs[d.docs.findIndex(y => y.id === x.id)] = n; else d.docs.push(n); }, 'حُفظت الوثيقة');
    },
    remove: x && (() => commit(d => { d.docs = d.docs.filter(y => y.id !== x.id); }, 'حُذفت الوثيقة'))
  });
}
function mileageForm() {
  openForm({
    title: 'كم يقرأ العداد الآن؟', fields: [['v', 'الممشى بالكيلومتر', 'int', data.mileage, 'huge']],
    save: async () => {
      const v = km('v', true), gap = v - data.mileage;
      if (gap < 0) confirmOnce(v, 'الرقم أقل من الحالي بمقدار ' + fmt(-gap) + ' كم.');
      if (gap > 20000) confirmOnce(v, 'الرقم أعلى من الحالي بمقدار ' + fmt(gap) + ' كم.');
      await commit(d => L.setMileage(d, v), 'حُفظ الممشى');
    }
  });
  const i = $('sheet').querySelector('input'); i.focus(); i.select();
}

// ---------- الملفات ----------
async function share(name, text, types) {
  for (const type of types) {
    const f = new File([text], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: types[0] })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return null; // لا نعرف هل حفظ المستخدم الملف
}
const b64 = buf => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(new Blob([buf])); });
const unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer;

// يُجهز الملف أولًا ثم يُشارك بضغطة ثانية، لأن iOS يشترط أن تلي المشاركة الضغطة مباشرة
let ready = null;
async function makeBackup() {
  openInfo('نسخة احتياطية', '<p>جارٍ تجهيز الملف…</p>');
  const photos = []; let missing = 0;
  for (const id of new Set(L.photoIds(data))) { const p = await Store.photo(id); if (p) photos.push({ id, type: p.type, data: await b64(p.buf) }); else missing++; }
  const text = JSON.stringify({ app: 'my-charger', at: new Date().toISOString(), data, photos });
  ready = { name: 'MyCharger-' + L.today() + '.json', text };
  openInfo('نسخة احتياطية', `<div class="note" style="margin-top:4px"><div class="r"><span>سجلات الصيانة</span><b>${data.records.length}</b></div><div class="r"><span>المصاريف</span><b>${data.expenses.length}</b></div><div class="r"><span>الصور</span><b>${photos.length}</b></div><div class="r"><span>الحجم</span><b>${fmt(text.length / 1048576, 1)} م.ب</b></div></div>${missing ? `<p class="warn">صور لم أجدها: ${missing}</p>` : ''}
  <p style="margin-top:14px">اختر «حفظ في الملفات» ثم iCloud Drive.</p><div class="stack"><button class="main" data-act="sendBackup">حفظ الملف</button></div>`);
}
async function backupDone() { meta.backup = Date.now(); meta.changes = 0; await Store.set('meta', meta); closeSheet(); render(); toast('حُفظت النسخة الاحتياطية'); }

function importSheet() {
  openInfo(data ? 'استعادة أو نقل بيانات' : 'نقل بياناتك', `<p>من نسختك الحالية: اضغط «نسخ احتياطي» فيها، ثم الصق النص هنا.</p><label>نص النسخة الاحتياطية<textarea id="paste" dir="ltr" autocapitalize="off" autocorrect="off" spellcheck="false" style="min-height:130px"></textarea></label>
  <div class="stack"><button class="main" data-act="readPaste">متابعة</button><button class="line" data-act="pickBackup">اختيار ملف نسخة احتياطية</button></div>`);
}
let incoming = null;
function readImport(text) {
  let j;
  try { j = JSON.parse(String(text).trim().replace(/^\ufeff/, '')); } catch (e) { throw new Error('النص ناقص أو ليس نسخة احتياطية'); }
  if (j && j.app === 'my-charger' && L.isNew(j.data)) incoming = { data: j.data, photos: Array.isArray(j.photos) ? j.photos : [], old: false };
  else if (L.isOld(j)) incoming = { data: L.migrate(j, String(text)), photos: [], old: true };
  else throw new Error('هذا الملف ليس نسخة صحيحة من My Charger');
  const d = incoming.data, row = (t, f) => `<div class="r"><span>${t}</span><b class="n">${data ? fmt(f(data)) + ' ← ' : ''}${fmt(f(d))}</b></div>`;
  openInfo('راجع الأرقام قبل الحفظ', `${data ? '<p class="s">الحالي ← الموجود في النسخة</p>' : ''}<div class="note" style="margin-top:4px">${row('الممشى', x => x.mileage)}${row('سجلات الصيانة', x => x.records.length)}${row('خطة الصيانة', x => x.services.length)}${row('بنود الفحص', x => x.inspections.length)}${row('المصاريف المستقلة', x => x.expenses.length)}${row('مجموع تكلفة الصيانة', x => x.records.reduce((t, r) => t + r.cost, 0))}</div>
  <div class="stack">${data ? '<button class="main" data-act="useMerge">دمج مع بياناتي</button><button class="line" data-act="useReplace">استبدال بياناتي</button><p class="s">الدمج لا يحذف شيئًا ويتجاهل المكرر. ويمكنك التراجع بعد الخيارين.</p>' : '<button class="main" data-act="useReplace">الأرقام صحيحة، احفظها</button>'}</div>`);
}
async function useImport(mode) {
  const inc = incoming;
  if (!inc) return;
  const next = mode === 'merge' ? L.merge(data, inc.data) : inc.data;
  if (!L.isNew(next)) throw new Error('البيانات غير صالحة، ولم يُحفظ شيء');
  await Store.putPhotos(inc.photos.map(p => ({ id: p.id, type: /^image\//.test(p.type) ? p.type : 'image/jpeg', buf: unb64(p.data) })));
  const prev = data;
  await Store.save(next, prev);
  data = next; undoData = prev; incoming = null;
  meta.changes = (meta.changes || 0) + 1; await Store.set('meta', meta);
  persist(); closeSheet(); tab = 'home'; render(true);
  toast(mode === 'merge' ? 'دُمجت البيانات' : 'نُقلت البيانات', !!prev);
}
async function calendar(uid, title, day, text, before) {
  const r = await share('my-charger.ics', L.ics(uid, title, day, text, before), ['text/calendar']);
  if (r !== false) toast('اختر إضافة الموعد إلى التقويم');
}
function persist() { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }

// ---------- الأوامر ----------
const by = (list, id) => list.find(x => x.id === id);
const ACT = {
  tab: b => { tab = b.dataset.v; month = null; render(true); },
  seg: b => { seg = b.dataset.v; render(); },
  year: b => { yr = String(Number(yr) + Number(b.dataset.v)); month = null; render(); },
  month: b => { const m = Number(b.dataset.v); month = month === m ? null : m; render(); },
  mileage: mileageForm,
  addRecord: b => recordForm(null, b.dataset.id),
  record: b => recordForm(by(data.records, b.dataset.id)),
  addService: () => serviceForm(null),
  service: b => serviceForm(by(data.services, b.dataset.id)),
  addExpense: () => expenseForm(null),
  expense: b => expenseForm(by(data.expenses, b.dataset.id)),
  inspection: b => checkForm(by(data.inspections, b.dataset.id)),
  entry: b => { const i = by(data.inspections, b.dataset.id); checkForm(i, by(i.entries, b.dataset.v)); },
  addDoc: () => docForm(null),
  doc: b => docForm(by(data.docs, b.dataset.id)),
  close: tryClose,
  remove: async () => { const f = form.remove; await f(); closeSheet(); },
  undo: async () => {
    if (!undoData) return;
    const now = data; await Store.save(undoData, now);
    data = undoData; undoData = null; render(); toast('تم التراجع');
  },
  pickPhoto: () => { $('pickPhoto').value = ''; $('pickPhoto').click(); },
  dropPhoto: b => { form.photos = form.photos.filter(x => x !== b.dataset.id); form.dirty = true; return drawPhotos(); },
  viewPhoto: async b => { const u = await photoUrl(b.dataset.id); if (u) { $('viewer').querySelector('img').src = u; $('viewer').showModal(); } },
  car: () => openInfo('صورة السيارة', '<div class="stack"><button class="main" data-act="pickCar">اختيار صورة أخرى</button><button class="del" data-act="removeCar">إزالة الصورة</button></div>'),
  pickCar: () => { $('pickCar').value = ''; $('pickCar').click(); },
  removeCar: async () => { await commit(d => { d.carPhoto = null; }, 'أُزيلت الصورة'); closeSheet(); },
  closeViewer: () => $('viewer').close(),
  backup: makeBackup,
  sendBackup: async () => {
    const r = await share(ready.name, ready.text, ['application/json', 'text/plain']);
    if (r === true) await backupDone();
    if (r === null) openInfo('نسخة احتياطية', '<p>هل حُفظ الملف في المكان الذي تريده؟</p><div class="stack"><button class="main" data-act="backupYes">نعم، حُفظ</button><button class="line" data-act="close">لا</button></div>');
  },
  backupYes: backupDone,
  importSheet,
  readPaste: () => { const t = $('paste').value; if (!t.trim()) throw new Error('الصق النص أولًا'); readImport(t); },
  pickBackup: () => { $('pickBackup').value = ''; $('pickBackup').click(); },
  useMerge: () => useImport('merge'),
  useReplace: () => useImport('replace'),
  fresh: () => {
    openForm({ title: 'كم يقرأ العداد الآن؟', fields: [['v', 'الممشى بالكيلومتر', 'int', '', 'huge']], submit: 'ابدأ', save: async () => {
      const d = L.empty(0); L.setMileage(d, km('v', true)); await Store.save(d, null); data = d; persist(); render(true);
    } });
  },
  history: async () => {
    const list = await Store.snapshots();
    openInfo('وضع سابق', list.length ? '<p class="s">يُحفظ وضعك الحالي أولًا، فيمكنك العودة إليه.</p>' + list.map((s, i) => `<button class="li" data-act="useSnap" data-v="${i}"><span class="g"><b>${dateText(localDay(s.at))}، ${new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b><span class="s">${fmt(s.data.mileage)} كم، سجلات الصيانة ${s.data.records.length}، المصاريف ${s.data.expenses.length}</span></span><span class="e">رجوع</span></button>`).join('') : '<p>لا توجد أوضاع سابقة بعد.</p>');
    ACT.useSnap = async b => { const s = list[Number(b.dataset.v)].data, now = data; await Store.save(s, now); data = s; undoData = now; closeSheet(); render(); toast('تم الرجوع', true); };
  },
  csv: async () => { await share('MyCharger-' + L.today() + '.csv', L.csv(data), ['text/csv']); },
  calService: b => { const x = L.due(data, by(data.services, b.dataset.id)); return calendar(x.service.id, x.service.name, x.date, 'موعد تقديري من My Charger. حدّث الممشى للتأكد.', 3); },
  calDoc: () => { const d = form.ref; return calendar(d.id, 'انتهاء: ' + d.name, d.expires, 'تذكير من My Charger', 14); }
};

let busy = false;
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || busy) return;
  const r = guard(async () => { await ACT[b.dataset.act](b); });
  if (/^(remove|use|undo|send|backupYes)/.test(b.dataset.act)) { busy = true; r.finally(() => { busy = false; }); }
});
$('sheet').addEventListener('input', e => { if (form && e.target.name) { form.dirty = true; $('sheet').querySelector('.err').hidden = true; } });
$('sheet').addEventListener('cancel', e => { e.preventDefault(); tryClose(); });
$('sheet').addEventListener('submit', e => {
  e.preventDefault();
  if (busy || !form) return;
  busy = true;
  guard(async () => { await form.save(); closeSheet(); }).finally(() => { busy = false; });
});
$('pickPhoto').addEventListener('change', e => guard(async () => {
  const f = e.target.files[0], target = form;
  if (!f || !target) return;
  const b = await shrink(f), id = 'p' + L.id();
  await Store.putPhotos([{ id, type: b.type, buf: await b.arrayBuffer() }]);
  if (form !== target) return;
  form.photos.push(id); form.dirty = true;
  await drawPhotos();
}));
$('pickCar').addEventListener('change', e => guard(async () => {
  const f = e.target.files[0];
  if (!f) return;
  const b = await shrink(f), id = 'p' + L.id();
  await Store.putPhotos([{ id, type: b.type, buf: await b.arrayBuffer() }]);
  await commit(d => { d.carPhoto = id; }, 'حُفظت صورة السيارة');
  closeSheet();
}));
$('pickBackup').addEventListener('change', e => guard(async () => { const f = e.target.files[0]; if (f) readImport(await f.text()); }));
// عند العودة للتطبيق في يوم آخر تُحدَّث الأرقام
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !$('sheet').open) render(); });

async function boot() {
  try {
    await Store.open();
    const d = await Store.get('data');
    meta = await Store.get('meta') || {};
    if (d && !L.isNew(d)) throw new Error('البيانات المحفوظة غير مكتملة');
    data = d || null;
    render(true);
    if (data) Store.sweep(data).catch(console.error);
  } catch (e) {
    console.error(e);
    // لا نكتب أي شيء عند الخطأ
    $('view').innerHTML = `<h1>تعذر فتح بياناتك</h1><p>لم يُغيّر أو يُحذف أي شيء. أغلق التطبيق وافتحه مرة أخرى.</p><p class="s">${esc(e && e.message || e)}</p>`;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
}
const booted = boot();
