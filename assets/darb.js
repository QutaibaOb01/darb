/* درب: what every page shares. The network (six cities, three crossings, Jordan in the middle),
   the settings the dashboard publishes (crossing status, prices, pickup points, WhatsApp, CliQ),
   the Firestore REST calls the public pages make, and small formatting helpers. */
(function () {
  'use strict';
  var FB = { project: 'darb-jo', key: 'AIzaSyD69wJg41ws7UW4-vnHv_TxYEyPeUNtsc4' };
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/';
  var SITE_URL = 'https://qutaibaob01.github.io/darb/';
  var ALERT_TOPIC = 'wassel-v2cdbg9arrgbghdqnaww';   // the ntfy topic already on the owner's phone (keep it private)
  var TZ = 'Asia/Amman';                              // Amman, Damascus, Beirut and Qurayyat all keep UTC+3 in winter

  /* ---------- the network ---------- */
  var ORDER = ['amm', 'zrq', 'irb', 'dam', 'bey', 'qry'];
  var CITIES = {
    amm: { name: 'عمّان', country: 'jo', lat: 31.954, lon: 35.910 },
    zrq: { name: 'الزرقاء', country: 'jo', lat: 32.072, lon: 36.088 },
    irb: { name: 'إربد', country: 'jo', lat: 32.556, lon: 35.850 },
    dam: { name: 'الشام', country: 'sy', lat: 33.513, lon: 36.292 },
    bey: { name: 'بيروت', country: 'lb', lat: 33.894, lon: 35.502 },
    qry: { name: 'القريات', country: 'sa', lat: 31.332, lon: 37.343 }
  };
  var COUNTRIES = { jo: 'الأردن', sy: 'سوريا', lb: 'لبنان', sa: 'السعودية' };
  var CROSSINGS = {
    jaber: { name: 'جابر–نصيب', sides: 'جابر بالأردن ونصيب بسوريا', between: ['jo', 'sy'] },
    masnaa: { name: 'المصنع', sides: 'جديدة يابوس بسوريا والمصنع بلبنان', between: ['sy', 'lb'] },
    omari: { name: 'العمري–الحديثة', sides: 'العمري بالأردن والحديثة بالسعودية', between: ['jo', 'sa'] }
  };
  var CROSS_ORDER = ['jaber', 'masnaa', 'omari'];
  /* countries on the way, in order. Jordan is the hub: Syria and Lebanon reach Saudi Arabia through it */
  var COUNTRY_PATH = {
    'jo-sy': ['jo', 'sy'], 'jo-lb': ['jo', 'sy', 'lb'], 'jo-sa': ['jo', 'sa'],
    'sy-lb': ['sy', 'lb'], 'sy-sa': ['sy', 'jo', 'sa'], 'lb-sa': ['lb', 'sy', 'jo', 'sa']
  };
  var ROUTE_META = {
    'amm-dam': { km: 200, h: [3, 5] }, 'zrq-dam': { km: 180, h: [3, 5] }, 'irb-dam': { km: 135, h: [2, 4] },
    'amm-bey': { km: 310, h: [6, 8] }, 'zrq-bey': { km: 295, h: [6, 8] }, 'irb-bey': { km: 250, h: [5, 7] },
    'amm-qry': { km: 190, h: [3, 4] }, 'zrq-qry': { km: 170, h: [3, 4] }, 'irb-qry': { km: 240, h: [4, 5] },
    'dam-bey': { km: 115, h: [2, 4] }, 'dam-qry': { km: 330, h: [6, 8] }, 'bey-qry': { km: 445, h: [9, 12] }
  };
  var COLORS = { jo: '#00704A', sy: '#E2416F', lb: '#16A0D6', sa: '#EE8A1C' };

  function routeKey(a, b) { return ORDER.indexOf(a) < ORDER.indexOf(b) ? a + '-' + b : b + '-' + a; }
  function validPair(a, b) { return !!(CITIES[a] && CITIES[b] && CITIES[a].country !== CITIES[b].country); }
  function countriesOn(a, b) {
    var ca = CITIES[a].country, cb = CITIES[b].country, k = ca + '-' + cb;
    if (COUNTRY_PATH[k]) return COUNTRY_PATH[k].slice();
    return (COUNTRY_PATH[cb + '-' + ca] || []).slice().reverse();
  }
  /* the crossings a trip goes through, in the order the traveller meets them */
  function crossingsFor(a, b) {
    var cs = countriesOn(a, b), out = [];
    for (var i = 0; i + 1 < cs.length; i++) {
      for (var id in CROSSINGS) { var w = CROSSINGS[id].between; if ((w[0] === cs[i] && w[1] === cs[i + 1]) || (w[1] === cs[i] && w[0] === cs[i + 1])) out.push(id); }
    }
    return out;
  }
  function routeMeta(a, b) { return ROUTE_META[routeKey(a, b)] || { km: 0, h: [0, 0] }; }
  function routeName(a, b) { return CITIES[a].name + ' ← ' + CITIES[b].name; }
  /* the colour of a trip is the colour of the country it goes to (or comes from, when it ends in Jordan) */
  function tripColor(a, b) { var cb = CITIES[b].country; return COLORS[cb === 'jo' ? CITIES[a].country : cb]; }
  function destinations(a) { return ORDER.filter(function (b) { return validPair(a, b); }); }
  function hoursText(h) { return h[0] === h[1] ? h[0] + ' ساعات' : h[0] + '–' + h[1] + ' ساعات'; }

  /* what the site shows when it cannot reach the dashboard's settings */
  var DEFAULTS = {
    crossings: {
      jaber: { state: 'open', note: 'رجع فتح الصبح 28 تشرين الأول 2026 بعد يوم إغلاق.', at: '' },
      masnaa: { state: 'open', note: 'شغّال مع زحمة. الخارجية الأردنية دعت الأردنيين لعدم السفر للبنان من 9 نيسان 2026، تأكد قبل ما تطلع.', at: '' },
      omari: { state: 'open', note: 'شغّال، والحركة عليه أكتر من العادة بهالفترة.', at: '' }
    },
    prices: {
      'amm-dam': { seat: 30, car: 120, bus: 15 }, 'zrq-dam': { seat: 30, car: 115, bus: 15 }, 'irb-dam': { seat: 25, car: 100, bus: 12 },
      'amm-bey': { seat: 45, car: 180, bus: 25 }, 'zrq-bey': { seat: 45, car: 175, bus: 25 }, 'irb-bey': { seat: 40, car: 160, bus: 22 },
      'amm-qry': { seat: 25, car: 100, bus: 15 }, 'zrq-qry': { seat: 25, car: 95, bus: 15 }, 'irb-qry': { seat: 30, car: 120, bus: 18 },
      'dam-bey': { seat: 25, car: 65, bus: 0 }, 'dam-qry': { seat: 55, car: 220, bus: 0 }, 'bey-qry': { seat: 75, car: 300, bus: 0 }
    },
    pickups: {
      amm: ['مركز النقل الدولي – دوار الشرق الأوسط', 'العبدلي', 'مطار الملكة علياء'],
      zrq: ['وسط الزرقاء', 'الزرقاء الجديدة', 'الرصيفة'],
      irb: ['مجمع الشمال الجديد', 'وسط إربد', 'دوار الجامعة'],
      dam: ['كراج السومرية', 'البرامكة', 'ساحة الأمويين', 'المزة', 'جرمانا'],
      bey: ['شارل حلو', 'الكولا', 'الحمرا', 'مطار بيروت'],
      qry: ['وسط القريات', 'منفذ الحديثة', 'مطار القريات']
    },
    wa: '962798313778',
    cliq: { alias: '', name: '' },
    notice: ''
  };
  var CACHE_KEY = 'darb-settings-v2';

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function merge(a, b) {
    var o = clone(a);
    Object.keys(b || {}).forEach(function (k) {
      var v = b[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o[k] = merge(o[k], v);
      else if (v !== undefined && v !== null) o[k] = clone(v);
    });
    return o;
  }
  /* settings saved before Beirut and Qurayyat: one border (Jaber) and one route */
  function migrate(d) {
    d = clone(d || {});
    if (d.border && !(d.crossings && d.crossings.jaber)) { d.crossings = d.crossings || {}; d.crossings.jaber = d.border; }
    delete d.border;
    var p = d.pickups;
    if (p && Array.isArray(p['amm-dam'])) { if (!p.amm) p.amm = p['amm-dam']; if (!p.dam && Array.isArray(p['dam-amm'])) p.dam = p['dam-amm']; }
    if (p) { delete p['amm-dam']; delete p['dam-amm']; }
    if (d.prices) delete d.prices['dam-amm'];
    return d;
  }

  /* ---------- Firestore REST: plain values in, typed fields out ---------- */
  function toVal(x) {
    if (x === null || x === undefined) return { nullValue: null };
    if (Array.isArray(x)) return { arrayValue: { values: x.map(toVal) } };
    if (typeof x === 'object') return { mapValue: { fields: toFields(x) } };
    if (typeof x === 'number') return Math.floor(x) === x ? { integerValue: String(x) } : { doubleValue: x };
    if (typeof x === 'boolean') return { booleanValue: x };
    return { stringValue: String(x) };
  }
  function toFields(o) { var f = {}; Object.keys(o).forEach(function (k) { f[k] = toVal(o[k]); }); return f; }
  function fromVal(v) {
    if (!v || 'nullValue' in v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return +v.integerValue;
    if ('doubleValue' in v) return +v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromVal);
    if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
    return null;
  }
  function fromFields(f) { var o = {}; Object.keys(f || {}).forEach(function (k) { o[k] = fromVal(f[k]); }); return o; }
  function url(path, q) { return BASE + path + '?key=' + FB.key + (q ? '&' + q : ''); }
  function configured() { return FB.project.indexOf('__') !== 0; }

  function getDoc(path) {
    if (!configured()) return Promise.reject(new Error('not-configured'));
    return fetch(url(path), { cache: 'no-store', credentials: 'omit' }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json().then(function (j) { return fromFields(j.fields); });
    });
  }
  /* create a document with its own id; if it is already there (sent before from this device), replace it.
     text/plain keeps these simple requests (no preflight), which keepalive needs */
  function putDoc(coll, id, obj) {
    if (!configured()) return Promise.reject(new Error('not-configured'));
    var body = JSON.stringify({ fields: toFields(obj) });
    return fetch(url(coll, 'documentId=' + encodeURIComponent(id)), { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' })
      .then(function (r) {
        if (r.status === 409) {
          return fetch(url(coll + '/' + encodeURIComponent(id), 'currentDocument.exists=true'), { method: 'PATCH', body: body, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' });
        }
        return r;
      })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return true; });
  }
  /* a copy that survives the page going away (the customer jumps to WhatsApp right after tapping send) */
  function beaconDoc(coll, id, obj) {
    if (!configured() || !navigator.sendBeacon) return false;
    try { return navigator.sendBeacon(url(coll, 'documentId=' + encodeURIComponent(id)), new Blob([JSON.stringify({ fields: toFields(obj) })], { type: 'text/plain;charset=UTF-8' })); } catch (e) { return false; }
  }

  /* ---------- settings: cached copy first, fresh copy when it arrives ---------- */
  var settings = DEFAULTS, listeners = [];
  try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.v) settings = merge(DEFAULTS, migrate(c.v)); } catch (e) { }
  function onSettings(fn) { listeners.push(fn); fn(settings); }
  function loadSettings() {
    return getDoc('settings/public').then(function (d) {
      if (!d) return;
      settings = merge(DEFAULTS, migrate(d));
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: d, at: Date.now() })); } catch (e) { }
      listeners.forEach(function (fn) { fn(settings); });
    }).catch(function () { });
  }
  function price(key, type) { var p = (settings.prices || {})[key] || {}; var v = +p[type]; return v > 0 ? v : null; }
  function cross(id) { var x = (settings.crossings || {})[id] || {}; return { state: CROSS_TXT[x.state] ? x.state : 'open', note: x.note || '', at: x.at || '' }; }
  /* the worst state on a trip: one closed crossing closes the road */
  function tripState(a, b) {
    var rank = { open: 0, busy: 1, closed: 2 }, worst = 'open';
    crossingsFor(a, b).forEach(function (id) { var s = cross(id).state; if (rank[s] > rank[worst]) worst = s; });
    return worst;
  }

  /* ---------- formatting ---------- */
  var LOC = 'ar-JO-u-nu-latn';
  function fmtDate(ymd, opts) {
    if (!ymd) return '';
    var p = ymd.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 9));
    return new Intl.DateTimeFormat(LOC, Object.assign({ weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }, opts || {})).format(d);
  }
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d)) return '';
    var mins = Math.round((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return 'هلّق';
    if (mins < 60) return 'من ' + mins + ' دقيقة';
    var hrs = Math.round(mins / 60);
    if (hrs < 24) return 'من ' + (hrs === 1 ? 'ساعة' : hrs === 2 ? 'ساعتين' : hrs + ' ساعات');
    return new Intl.DateTimeFormat(LOC, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(d);
  }
  function todayYMD(add) {
    var d = new Date(Date.now() + (add || 0) * 864e5);
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);   // YYYY-MM-DD
  }
  /* the hour and minute in Amman, for the map's light and its clock */
  function ammanNow() {
    var parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    var h = 0, m = 0; parts.forEach(function (p) { if (p.type === 'hour') h = +p.value; if (p.type === 'minute') m = +p.value; });
    return { h: h, m: m, text: (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m };
  }
  function timeOfDay(h) { return h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night'; }
  function money(n, cur) { if (n == null || n === '' || isNaN(n)) return ''; return (Math.round(n * 100) / 100) + (cur === 'USD' ? ' $' : ' د.أ'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function digitsLatin(s) { return String(s || '').replace(/[\u0660-\u0669]/g, function (x) { return x.charCodeAt(0) - 0x660; }).replace(/[\u06F0-\u06F9]/g, function (x) { return x.charCodeAt(0) - 0x6F0; }); }

  /* ---------- ids ---------- */
  var CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function rand(n, abc) { var a = new Uint8Array(n), o = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) o += abc[a[i] % abc.length]; return o; }
  function newCode() { return 'D-' + rand(4, CODE_ABC); }
  function newToken() { return rand(22, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'); }

  /* ---------- the crossings, as the dashboard last set them ---------- */
  var CROSS_TXT = { open: 'مفتوح', busy: 'زحمة', closed: 'مسكّر' };
  var CROSS_LONG = { open: 'مفتوح', busy: 'مفتوح بس في زحمة', closed: 'مسكّر هلّق' };
  /* any element with data-cross="jaber" gets its light, words, note and time filled in */
  function paintCrossings(root) {
    onSettings(function (s) {
      root.querySelectorAll('[data-cross]').forEach(function (el) {
        var x = cross(el.dataset.cross), q = function (sel) { return el.matches(sel) ? [el] : Array.prototype.slice.call(el.querySelectorAll(sel)); };
        el.dataset.state = x.state;
        q('[data-cross-light]').forEach(function (l) { l.className = 'light ' + x.state; });
        q('[data-cross-text]').forEach(function (t) { t.textContent = (t.dataset.crossText === 'long' ? CROSS_LONG : CROSS_TXT)[x.state]; });
        q('[data-cross-note]').forEach(function (n) { n.textContent = x.note; n.hidden = !x.note; });
        q('[data-cross-when]').forEach(function (w) { w.textContent = x.at ? 'آخر تحديث ' + fmtWhen(x.at) : ''; });
      });
      root.querySelectorAll('[data-notice]').forEach(function (el) { el.textContent = s.notice || ''; el.hidden = !s.notice; });
      root.querySelectorAll('a[data-wa]').forEach(function (a) { a.href = 'https://wa.me/' + s.wa + (a.dataset.wa ? '?text=' + encodeURIComponent(a.dataset.wa) : ''); });
    });
  }

  function waLink(text, to) { return 'https://wa.me/' + (to || settings.wa) + '?text=' + encodeURIComponent(text); }

  /* a push on the owner's phone (ntfy): only the booking number and the trip, nothing private */
  function alertOwner(title, message) {
    if (!ALERT_TOPIC) return;
    var msg = JSON.stringify({ topic: ALERT_TOPIC, title: title, message: message, priority: 4, tags: ['oncoming_automobile'] });
    try { if (navigator.sendBeacon && navigator.sendBeacon('https://ntfy.sh/', new Blob([msg], { type: 'text/plain;charset=UTF-8' }))) return; } catch (e) { }
    try { fetch('https://ntfy.sh/', { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body: msg }).catch(function () { }); } catch (e) { }
  }

  function toast(text, ms) {
    var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = text;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, ms || 3200);
  }

  /* ---------- header: menu on phones, a shadow once the page scrolls ---------- */
  function header() {
    var top = document.querySelector('.top'), btn = document.querySelector('.menu-btn'), nav = document.querySelector('.nav');
    if (btn && nav) btn.addEventListener('click', function () { var o = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    if (nav) nav.addEventListener('click', function (e) { if (e.target.closest('a')) { nav.classList.remove('open'); if (btn) btn.setAttribute('aria-expanded', 'false'); } });
    if (top) { var f = function () { top.classList.toggle('scrolled', window.scrollY > 8); }; window.addEventListener('scroll', f, { passive: true }); f(); }
  }

  window.DARB = {
    FB: FB, SITE_URL: SITE_URL, TZ: TZ, DEFAULTS: DEFAULTS,
    ORDER: ORDER, CITIES: CITIES, COUNTRIES: COUNTRIES, CROSSINGS: CROSSINGS, CROSS_ORDER: CROSS_ORDER, COLORS: COLORS,
    CROSS_TXT: CROSS_TXT, CROSS_LONG: CROSS_LONG,
    routeKey: routeKey, validPair: validPair, countriesOn: countriesOn, crossingsFor: crossingsFor, routeMeta: routeMeta,
    routeName: routeName, tripColor: tripColor, destinations: destinations, hoursText: hoursText,
    get settings() { return settings; },
    onSettings: onSettings, loadSettings: loadSettings, configured: configured, migrate: migrate, merge: merge,
    price: price, cross: cross, tripState: tripState,
    getDoc: getDoc, putDoc: putDoc, beaconDoc: beaconDoc,
    fmtDate: fmtDate, fmtWhen: fmtWhen, todayYMD: todayYMD, ammanNow: ammanNow, timeOfDay: timeOfDay,
    money: money, esc: esc, digitsLatin: digitsLatin,
    newCode: newCode, newToken: newToken, paintCrossings: paintCrossings,
    waLink: waLink, alertOwner: alertOwner, toast: toast, header: header
  };
  document.addEventListener('DOMContentLoaded', function () { header(); paintCrossings(document); loadSettings(); });
})();
