/* درب: what every page shares. The settings the dashboard publishes (border status, prices, pickup points,
   WhatsApp, CliQ), the Firestore REST calls the public pages make, and small formatting helpers. */
(function () {
  'use strict';
  var FB = { project: 'darb-jo', key: 'AIzaSyD69wJg41ws7UW4-vnHv_TxYEyPeUNtsc4' };
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + FB.project + '/databases/(default)/documents/';
  var SITE_URL = 'https://qutaibaob01.github.io/darb/';
  var ALERT_TOPIC = 'wassel-v2cdbg9arrgbghdqnaww';   // the ntfy topic already on the owner's phone (keep it private)
  var TZ = 'Asia/Amman';                              // Amman and Damascus share the clock (UTC+3 all year)

  /* what the site shows when it cannot reach the dashboard's settings */
  var DEFAULTS = {
    border: { state: 'open', note: 'رجع فتح الصبح 28 تشرين الأول 2026 بعد يوم إغلاق.', at: '2026-10-28T06:00:00+03:00' },
    prices: {
      'amm-dam': { seat: 30, car: 120, bus: 15 },
      'dam-amm': { seat: 30, car: 120, bus: 15 }
    },
    pickups: {
      'amm-dam': ['مركز النقل الدولي – دوار الشرق الأوسط', 'العبدلي', 'مطار الملكة علياء', 'إربد', 'الزرقاء'],
      'dam-amm': ['كراجات السومرية', 'البرامكة', 'ساحة الأمويين', 'المزة', 'جرمانا']
    },
    wa: '962798313778',
    cliq: { alias: '', name: '' },
    notice: ''
  };
  var CACHE_KEY = 'darb-settings-v1';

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
  try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.v) settings = merge(DEFAULTS, c.v); } catch (e) { }
  function onSettings(fn) { listeners.push(fn); fn(settings); }
  function loadSettings() {
    return getDoc('settings/public').then(function (d) {
      if (!d) return;
      settings = merge(DEFAULTS, d);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: d, at: Date.now() })); } catch (e) { }
      listeners.forEach(function (fn) { fn(settings); });
    }).catch(function () { });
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
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    return parts;   // YYYY-MM-DD
  }
  function money(n, cur) { if (n == null || n === '' || isNaN(n)) return ''; return (Math.round(n * 100) / 100) + (cur === 'USD' ? ' $' : ' د.أ'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function digitsLatin(s) { return String(s || '').replace(/[\u0660-\u0669]/g, function (x) { return x.charCodeAt(0) - 0x660; }).replace(/[\u06F0-\u06F9]/g, function (x) { return x.charCodeAt(0) - 0x6F0; }); }

  /* ---------- ids ---------- */
  var CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function rand(n, abc) { var a = new Uint8Array(n), o = ''; crypto.getRandomValues(a); for (var i = 0; i < n; i++) o += abc[a[i] % abc.length]; return o; }
  function newCode() { return 'D-' + rand(4, CODE_ABC); }
  function newToken() { return rand(22, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'); }

  /* ---------- the border, as the dashboard last set it ---------- */
  var BORDER_TXT = { open: 'المعبر مفتوح', busy: 'المعبر مفتوح بس في ازدحام', closed: 'المعبر مسكّر هلّق' };
  function borderText(b) { return BORDER_TXT[(b && b.state) || 'open'] || BORDER_TXT.open; }
  function paintBorder(root) {
    onSettings(function (s) {
      var b = s.border || {}, st = BORDER_TXT[b.state] ? b.state : 'open';
      root.querySelectorAll('[data-border-light]').forEach(function (el) { el.className = 'light ' + st; });
      root.querySelectorAll('[data-border-text]').forEach(function (el) { el.textContent = BORDER_TXT[st]; });
      root.querySelectorAll('[data-border-pill]').forEach(function (el) { el.className = 'pill ' + st; el.textContent = BORDER_TXT[st]; });
      root.querySelectorAll('[data-border-note]').forEach(function (el) { el.textContent = b.note || ''; el.hidden = !b.note; });
      root.querySelectorAll('[data-border-when]').forEach(function (el) { el.textContent = b.at ? 'آخر تحديث ' + fmtWhen(b.at) : ''; });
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

  /* ---------- header: menu on phones, a line once the page scrolls ---------- */
  function header() {
    var top = document.querySelector('.top'), btn = document.querySelector('.menu-btn'), nav = document.querySelector('.nav');
    if (btn && nav) btn.addEventListener('click', function () { var o = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    if (top) { var f = function () { top.classList.toggle('scrolled', window.scrollY > 8); }; window.addEventListener('scroll', f, { passive: true }); f(); }
  }

  window.DARB = {
    FB: FB, SITE_URL: SITE_URL, TZ: TZ, DEFAULTS: DEFAULTS,
    get settings() { return settings; },
    onSettings: onSettings, loadSettings: loadSettings, configured: configured,
    getDoc: getDoc, putDoc: putDoc, beaconDoc: beaconDoc,
    fmtDate: fmtDate, fmtWhen: fmtWhen, todayYMD: todayYMD, money: money, esc: esc, digitsLatin: digitsLatin,
    newCode: newCode, newToken: newToken, borderText: borderText, paintBorder: paintBorder,
    waLink: waLink, alertOwner: alertOwner, toast: toast, header: header
  };
  document.addEventListener('DOMContentLoaded', function () { header(); paintBorder(document); loadSettings(); });
})();
