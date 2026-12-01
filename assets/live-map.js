/* عطريقك: the realistic map. NASA satellite imagery of the region (Blue Marble with relief and sea floor by day,
   the Black Marble city lights by night, blended by where the sun really is over Amman), mountains shaded from
   elevation tiles and lit from the real sun, the twelve routes on their real roads, the three crossings with
   their state, and GMCs, ordinary cars and buses driving the routes, queueing and stopping at the crossings.
   A street map is one tap away. Without WebGL, or if the map library cannot load, the drawn map takes over. */
(function () {
  'use strict';
  var D = window.DARB;
  var ML = 'https://unpkg.com/maplibre-gl@5.24.1/dist/';
  var RTL = 'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js';
  var GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  var DAY_TILES = GIBS + 'BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';
  var NIGHT_TILES = GIBS + 'VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';
  var DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  var STREET = 'https://tiles.openfreemap.org/styles/liberty';
  var BOUNDS = [[35.42, 31.24], [37.45, 33.97]];
  var AMMAN = { lat: 31.95, lon: 35.93 };
  var CREDIT = 'صور الأرض: <a href="https://www.earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> · التضاريس: Mapzen/AWS · الطرق: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

  /* ---------- loading the map library once, only when a map is wanted ---------- */
  var lib = null;
  function loadLib() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (lib) return lib;
    lib = new Promise(function (res, rej) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ML + 'maplibre-gl.css'; document.head.appendChild(l);
      var s = document.createElement('script'); s.src = ML + 'maplibre-gl.js'; s.async = true;
      s.onload = function () { window.maplibregl ? res(window.maplibregl) : rej(new Error('no-lib')); };
      s.onerror = function () { rej(new Error('lib-failed')); };
      document.head.appendChild(s);
      setTimeout(function () { rej(new Error('lib-timeout')); }, 15000);
    });
    return lib;
  }
  function hasGL() { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }

  /* ---------- the sun over Amman: how high, and from where ---------- */
  var RAD = Math.PI / 180;
  function sunAt(t, lat, lon) {
    var d = t / 864e5 - 10957.5;                                     // days since noon, 1 January 2000
    var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * RAD, H = gmst + lon * RAD - ra, la = lat * RAD;
    var alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
    var az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
    return { alt: alt / RAD, az: (az / RAD + 360) % 360 };
  }
  var FIXED = { dawn: { alt: 1, az: 105 }, day: { alt: 48, az: 165 }, dusk: { alt: -1, az: 252 }, night: { alt: -30, az: 0 } };
  function sunNow() {
    var q = new URLSearchParams(location.search).get('tod');
    return FIXED[q] || sunAt(Date.now(), AMMAN.lat, AMMAN.lon);
  }

  /* ---------- roads: each route as a path from a to b, with distances along it and its crossings ---------- */
  function km(a, b) {
    var la1 = a[1] * RAD, la2 = b[1] * RAD, dla = la2 - la1, dlo = (b[0] - a[0]) * RAD;
    var h = Math.sin(dla / 2) * Math.sin(dla / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
    return 12742 * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    var la1 = a[1] * RAD, la2 = b[1] * RAD, dlo = (b[0] - a[0]) * RAD;
    return (Math.atan2(Math.sin(dlo) * Math.cos(la2), Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dlo)) / RAD + 360) % 360;
  }
  var paths = {};
  function roadPts(a, b) {
    var R = window.DARB_ROADS || {}, k = D.routeKey(a, b), C = D.CITIES;
    var pts = (R[k] || [[C[a].lon, C[a].lat], [C[b].lon, C[b].lat]]).slice();
    if (R[k] && k.slice(0, 3) !== a) pts.reverse();
    return pts;
  }
  function pathFor(a, b) {
    var id = a + '>' + b; if (paths[id]) return paths[id];
    var pts = roadPts(a, b), cum = [0], i;
    for (i = 1; i < pts.length; i++) cum.push(cum[i - 1] + km(pts[i - 1], pts[i]));
    var gates = D.crossingsFor(a, b).map(function (g) {
      var c = [D.CROSSINGS[g].lon, D.CROSSINGS[g].lat], kx = Math.cos(c[1] * RAD), best = 1e9, at = 0;
      for (var j = 0; j < pts.length - 1; j++) {
        var ax = pts[j][0] * kx, ay = pts[j][1], bx = pts[j + 1][0] * kx, by = pts[j + 1][1], cx = c[0] * kx, cy = c[1];
        var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / L)) : 0;
        var ex = ax + t * dx - cx, ey = ay + t * dy - cy, dd = ex * ex + ey * ey;
        if (dd < best) { best = dd; at = cum[j] + t * (cum[j + 1] - cum[j]); }
      }
      return { id: g, at: at };
    }).sort(function (x, y) { return x.at - y.at; });
    paths[id] = { a: a, b: b, pts: pts, cum: cum, total: cum[cum.length - 1], gates: gates };
    return paths[id];
  }
  function pointAt(p, s) {
    var lo = 0, hi = p.cum.length - 1;
    if (s <= 0) return { ll: p.pts[0], brg: bearing(p.pts[0], p.pts[1]) };
    if (s >= p.total) return { ll: p.pts[hi], brg: bearing(p.pts[hi - 1], p.pts[hi]) };
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (p.cum[mid] <= s) lo = mid; else hi = mid; }
    var t = (s - p.cum[lo]) / ((p.cum[hi] - p.cum[lo]) || 1), A = p.pts[lo], B = p.pts[hi];
    return { ll: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], brg: bearing(A, B) };
  }
  function bbox(pts, pad) {
    var x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    pts.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    pad = pad || 0; return [[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]];
  }
  /* where a live position sits on its route: km along it, km left, and the crossings still ahead */
  D.routeProgress = function (a, b, lng, lat) {
    if (!D.validPair(a, b) || lng == null || lat == null) return null;
    var p = pathFor(a, b), kx = Math.cos(lat * RAD), best = 1e9, at = 0;
    for (var j = 0; j < p.pts.length - 1; j++) {
      var ax = p.pts[j][0] * kx, ay = p.pts[j][1], bx = p.pts[j + 1][0] * kx, by = p.pts[j + 1][1], cx = lng * kx, cy = lat;
      var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / L)) : 0;
      var ex = ax + t * dx - cx, ey = ay + t * dy - cy, dd = ex * ex + ey * ey;
      if (dd < best) { best = dd; at = p.cum[j] + t * (p.cum[j + 1] - p.cum[j]); }
    }
    return { along: at, total: p.total, left: Math.max(0, p.total - at), off: Math.sqrt(best) * 111, ahead: p.gates.filter(function (g) { return g.at > at + 0.5; }).map(function (g) { return g.id; }) };
  };
  function roadsFC() {
    var R = window.DARB_ROADS || {};
    return { type: 'FeatureCollection', features: Object.keys(R).map(function (k) { return { type: 'Feature', properties: { k: k }, geometry: { type: 'LineString', coordinates: R[k] } }; }) };
  }

  /* ---------- the vehicles, seen from above, nose up ---------- */
  var GLASS = '#22323a';
  function gmcSvg(body, roof) {
    return '<svg viewBox="0 0 24 50" width="13" height="27" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="47" rx="5.5" fill="' + body + '" stroke="rgba(0,0,0,.6)" stroke-width="1.2"/>' +
      '<path d="M4 10.5Q12 7.6 20 10.5L19 17H5Z" fill="' + GLASS + '"/><rect x="4.6" y="18.4" width="14.8" height="21" rx="2.2" fill="' + roof + '"/>' +
      '<path d="M7.2 20.5v16.5M16.8 20.5v16.5" stroke="rgba(0,0,0,.28)" stroke-width="1.2"/><path d="M5 41.2H19L18 45.6H6Z" fill="' + GLASS + '"/>' +
      '<rect x="3" y="2.3" width="5" height="2.2" rx="1" fill="#FFF7CF"/><rect x="16" y="2.3" width="5" height="2.2" rx="1" fill="#FFF7CF"/>' +
      '<rect x="3.2" y="46.2" width="4.4" height="1.9" rx=".9" fill="#E0322A"/><rect x="16.4" y="46.2" width="4.4" height="1.9" rx=".9" fill="#E0322A"/></svg>';
  }
  function carSvg(body, roof, taxi) {
    return '<svg viewBox="0 0 22 42" width="11" height="21" aria-hidden="true"><rect x="2" y="1.5" width="18" height="39" rx="6.5" fill="' + body + '" stroke="rgba(0,0,0,.6)" stroke-width="1.1"/>' +
      '<path d="M4.6 12.2Q11 9.6 17.4 12.2L16.4 17.2H5.6Z" fill="' + GLASS + '"/><rect x="5.2" y="17.8" width="11.6" height="11.2" rx="2.2" fill="' + roof + '"/>' +
      (taxi ? '<rect x="8.2" y="21.4" width="5.6" height="3.2" rx="1" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width=".6"/>' : '') +
      '<path d="M5.6 29.6H16.4L15.5 33.6H6.5Z" fill="' + GLASS + '"/><rect x="3.6" y="2.4" width="4" height="2" rx="1" fill="#FFF7CF"/><rect x="14.4" y="2.4" width="4" height="2" rx="1" fill="#FFF7CF"/>' +
      '<rect x="3.8" y="37.9" width="3.6" height="1.7" rx=".8" fill="#E0322A"/><rect x="14.6" y="37.9" width="3.6" height="1.7" rx=".8" fill="#E0322A"/></svg>';
  }
  function busSvg() {
    return '<svg viewBox="0 0 26 70" width="13" height="35" aria-hidden="true"><rect x="1.5" y="1.5" width="23" height="67" rx="4.5" fill="#F7F7F2" stroke="rgba(0,0,0,.6)" stroke-width="1.2"/>' +
      '<rect x="3.6" y="3.4" width="18.8" height="6.6" rx="2.4" fill="' + GLASS + '"/><rect x="1.5" y="11" width="2.6" height="54" fill="#00704A"/><rect x="21.9" y="11" width="2.6" height="54" fill="#00704A"/>' +
      '<rect x="7.5" y="22" width="11" height="9" rx="1.8" fill="#DADAD2" stroke="rgba(0,0,0,.18)" stroke-width=".8"/><rect x="7.5" y="42" width="11" height="9" rx="1.8" fill="#DADAD2" stroke="rgba(0,0,0,.18)" stroke-width=".8"/>' +
      '<rect x="3.4" y="2.4" width="4.6" height="1.8" rx=".9" fill="#FFF7CF"/><rect x="18" y="2.4" width="4.6" height="1.8" rx=".9" fill="#FFF7CF"/>' +
      '<rect x="3.6" y="66.2" width="4" height="1.6" rx=".8" fill="#E0322A"/><rect x="18.4" y="66.2" width="4" height="1.6" rx=".8" fill="#E0322A"/></svg>';
  }
  var LOOKS = {
    gmc: [function () { return gmcSvg('#16191B', '#24292C'); }, function () { return gmcSvg('#F4F4F0', '#E2E2DC'); }, function () { return gmcSvg('#B9BEC2', '#A8AEB2'); }],
    car: [function () { return carSvg('#F5C518', '#E9B80C', true); }, function () { return carSvg('#F2F2EE', '#E0E0DA'); }, function () { return carSvg('#2E5C8A', '#284F77'); }],
    bus: [busSvg]
  };
  var LEN_PX = { gmc: 27, car: 21, bus: 35 };
  var SPEED = { gmc: 9, car: 10.5, bus: 7.2 };   // km of road per second on screen

  /* ---------- the map ---------- */
  D.LiveMap = function (root, opts) {
    opts = opts || {};
    var api = { select: function () { }, map: null, cities: {}, gates: {}, ready: null, errors: [] };
    root.__lm = api;
    var pending = null, fallback = null, pendingDriver = null;
    api.select = function (a, b) { pending = [a, b]; if (fallback) fallback.select(a, b); };
    api.setDriver = function (p) { pendingDriver = p; if (fallback && fallback.setDriver) fallback.setDriver(p); };
    function useFallback() {
      if (fallback || api.map) return;
      root.classList.remove('is-live', 'is-loading');
      fallback = D.Map(root, opts);
      api.cities = fallback.cities; api.gates = fallback.gates;
      if (pending) fallback.select(pending[0], pending[1]);
      if (pendingDriver && fallback.setDriver) fallback.setDriver(pendingDriver);
    }
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!hasGL() || !window.DARB_ROADS) { useFallback(); api.ready = Promise.resolve(api); return api; }
    root.classList.add('is-live', 'is-loading');
    api.ready = loadLib().then(function (ml) {
      try { build(ml); } catch (e) {
        try { if (api.map) api.map.remove(); } catch (x) { }
        api.map = null; api.cities = {}; api.gates = {};
        Array.prototype.slice.call(root.children).forEach(function (c) { c.remove(); });
        useFallback();
      }
      return api;
    }).catch(function () { useFallback(); return api; });
    return api;

    function build(ml) {
      var mapEl = document.createElement('div'); mapEl.className = 'lm-canvas'; root.appendChild(mapEl);
      var interactive = opts.interactive !== false, satellite = true, threeD = false;
      var map = new ml.Map({
        container: mapEl, style: satStyle(), bounds: BOUNDS, fitBoundsOptions: { padding: pad() },
        attributionControl: false, interactive: interactive, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        scrollZoom: false, cooperativeGestures: interactive && matchMedia('(pointer: coarse)').matches,
        maxZoom: 11, minZoom: 5.5, fadeDuration: 150, renderWorldCopies: false,
        locale: {
          'CooperativeGesturesHandler.MobileHelpText': 'حرّك الخريطة بإصبعين',
          'CooperativeGesturesHandler.WindowsHelpText': 'كبّر بالعجلة وإنت ضاغط Ctrl',
          'CooperativeGesturesHandler.MacHelpText': 'كبّر بالعجلة وإنت ضاغط ⌘',
          'NavigationControl.ZoomIn': 'كبّر', 'NavigationControl.ZoomOut': 'صغّر'
        }
      });
      api.map = map;
      map.addControl(new ml.AttributionControl({ compact: true, customAttribution: CREDIT }), 'bottom-left');
      if (interactive) map.addControl(new ml.NavigationControl({ showCompass: false }), 'bottom-left');
      var failTimer = setTimeout(function () { if (!map.loaded()) { /* tiles slow: keep the map, it fills in */ } }, 8000);
      map.on('error', function (e) { if (api.errors.length < 20) api.errors.push(String((e && e.error && e.error.message) || e)); });
      /* ready once the style is in, and again after a switch to the street map; not "isStyleLoaded", which stays false
         while any tile or the selected road is still on its way and would leave a tap unanswered */
      var ready = false;
      map.on('load', function () {
        ready = true;
        clearTimeout(failTimer); root.classList.remove('is-loading'); light(); paintStates(); if (pending) select(pending[0], pending[1], true);
        root.querySelectorAll('.maplibregl-compact-show').forEach(function (e) { e.classList.remove('maplibregl-compact-show'); });
      });

      function satStyle() {
        return {
          version: 8,
          sources: {
            day: { type: 'raster', tiles: [DAY_TILES], tileSize: 256, maxzoom: 8 },
            night: { type: 'raster', tiles: [NIGHT_TILES], tileSize: 256, maxzoom: 8 },
            dem: { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 11 },
            roads: { type: 'geojson', data: roadsFC() },
            sel: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
            tint: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[30, 27], [42, 27], [42, 38], [30, 38], [30, 27]]] } } }
          },
          layers: [
            { id: 'bg', type: 'background', paint: { 'background-color': '#0B2738' } },
            { id: 'day', type: 'raster', source: 'day', paint: { 'raster-resampling': 'linear', 'raster-fade-duration': 250 } },
            { id: 'night', type: 'raster', source: 'night', paint: { 'raster-opacity': 0, 'raster-fade-duration': 250 } },
            { id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#2A1B0B', 'hillshade-highlight-color': '#FFF4DA', 'hillshade-accent-color': '#4A3A22', 'hillshade-illumination-anchor': 'map' } },
            { id: 'tint', type: 'fill', source: 'tint', paint: { 'fill-color': '#FF8A3D', 'fill-opacity': 0 } }
          ].concat(overlayLayers())
        };
      }
      function overlayLayers() {
        var w = ['interpolate', ['linear'], ['zoom'], 6, 1, 9, 2.6, 11, 4];
        return [
          { id: 'roads-case', type: 'line', source: 'roads', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': 'rgba(20, 14, 6, .55)', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 9, 6, 11, 8] } },
          { id: 'roads', type: 'line', source: 'roads', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#FFF2D2', 'line-width': w } },
          { id: 'sel-glow', type: 'line', source: 'sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#FFB627', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 12, 10, 26], 'line-blur': 9, 'line-opacity': .55 } },
          { id: 'sel-case', type: 'line', source: 'sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 6, 10, 11] } },
          { id: 'sel-line', type: 'line', source: 'sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#145E78', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3.4, 10, 6.5] } },
          { id: 'sel-flow', type: 'line', source: 'sel', layout: { 'line-join': 'round', 'line-cap': 'butt' }, paint: { 'line-color': '#FFFFFF', 'line-opacity': .85, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 10, 2.4], 'line-dasharray': [0, 4, 3] } }
        ];
      }
      function pad() {
        var p = typeof opts.padding === 'function' ? opts.padding() : (opts.padding || 28);
        return typeof p === 'number' ? { top: p, bottom: p, left: p, right: p } : p;
      }

      /* ---------- cities and crossings, as HTML so the Arabic reads right ---------- */
      var SIDE = { bey: 'w', dam: 'e', irb: 'w', zrq: 'e', amm: 'w', qry: 's' }, GSIDE = { masnaa: 'w', jaber: 'e', omari: 'w' };
      D.ORDER.forEach(function (code) {
        var c = D.CITIES[code], el = document.createElement('div');
        el.className = 'm-city lm-city side-' + SIDE[code]; el.dataset.city = code;
        el.innerHTML = '<i class="dot"></i><span class="nm"><b>' + c.name + '</b><small>' + D.COUNTRIES[c.country] + '</small></span>';
        if (opts.onPick && interactive) {
          el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'اختار ' + c.name);
          el.addEventListener('click', function (e) { e.stopPropagation(); opts.onPick(code); });
          el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick(code); } });
        }
        new ml.Marker({ element: el, anchor: 'center' }).setLngLat([c.lon, c.lat]).addTo(map);
        api.cities[code] = el;
      });
      D.CROSS_ORDER.forEach(function (id) {
        var x = D.CROSSINGS[id], el = document.createElement('div');
        el.className = 'm-gate lm-gate side-' + GSIDE[id]; el.dataset.gate = id;
        el.innerHTML = '<i class="booth"><i class="light"></i></i><span class="gn"><b>' + x.name + '</b><small class="m-gstate"></small></span>';
        new ml.Marker({ element: el, anchor: 'center' }).setLngLat([x.lon, x.lat]).addTo(map);
        api.gates[id] = el;
      });

      /* ---------- the clock, the legend and the two switches ---------- */
      var clock = document.createElement('div'); clock.className = 'm-clock'; clock.setAttribute('aria-hidden', 'true');
      clock.innerHTML = '<b></b><span></span>'; root.appendChild(clock);
      if (opts.legend !== false) {
        var legend = document.createElement('div'); legend.className = 'm-legend lm-legend'; legend.setAttribute('aria-hidden', 'true');
        legend.innerHTML = '<span><i class="light open"></i>مفتوح</span><span><i class="light busy"></i>زحمة</span><span><i class="light closed"></i>مسكّر</span>' +
          '<span class="lv">' + LOOKS.gmc[0]() + 'جمس</span><span class="lv">' + LOOKS.car[0]() + 'سيارة</span><span class="lv">' + LOOKS.bus[0]() + 'باص</span>';
        root.appendChild(legend);
      }
      if (interactive && opts.switches !== false) {
        var sw = document.createElement('div'); sw.className = 'lm-switch';
        sw.innerHTML = '<button type="button" data-sw="view" aria-pressed="false">خريطة الشوارع</button><button type="button" data-sw="3d" aria-pressed="false">مجسّم</button>';
        root.appendChild(sw);
        sw.addEventListener('click', function (e) {
          var b = e.target.closest('[data-sw]'); if (!b) return;
          if (b.dataset.sw === 'view') { satellite = !satellite; b.textContent = satellite ? 'خريطة الشوارع' : 'قمر صناعي'; b.setAttribute('aria-pressed', satellite ? 'false' : 'true'); swapStyle(); }
          else { threeD = !threeD; b.setAttribute('aria-pressed', threeD ? 'true' : 'false'); tilt(); }
        });
      }
      function swapStyle() {
        var keep = function (prev, next) {
          var src = {}, ours = ['roads', 'sel'];
          ours.forEach(function (k) { src[k] = prev.sources[k]; });
          if (!satellite) src.dem = { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 11 };
          return Object.assign({}, next, { sources: Object.assign({}, next.sources, src), layers: next.layers.concat(overlayLayers()) });
        };
        if (!satellite) {
          try { if (ml.getRTLTextPluginStatus && ml.getRTLTextPluginStatus() === 'unavailable') ml.setRTLTextPlugin(RTL, true); } catch (e) { }
          root.dataset.view = 'street'; ready = false;
          map.setStyle(STREET, { transformStyle: keep });
        } else {
          root.dataset.view = 'sat'; ready = false;
          map.setStyle(satStyle());
        }
        map.once('styledata', function () { setTimeout(function () { ready = true; if (threeD) tilt(true); light(); var s2 = pending || sel; if (s2) select(s2[0], s2[1], false, true); if (pendingDriver) placeMe(pendingDriver); }, 50); });
      }
      function tilt(keepCamera) {
        if (threeD) {
          if (!map.getSource('dem')) map.addSource('dem', { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 11 });
          map.setTerrain({ source: 'dem', exaggeration: 1.7 });
          if (!keepCamera) map.easeTo({ pitch: 58, bearing: -12, duration: 1400 });
        } else {
          map.setTerrain(null);
          map.easeTo({ pitch: 0, bearing: 0, duration: 1000 });
        }
      }

      /* ---------- light: the real sun over Amman, or ?tod= for a fixed hour ---------- */
      function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
      function light() {
        var s = sunNow(), w = clamp((s.alt + 6) / 12, 0, 1), gold = clamp(1 - Math.abs(s.alt - 2) / 9, 0, 1);
        var tod = w < 0.2 ? 'night' : w < 0.8 ? (s.az < 180 ? 'dawn' : 'dusk') : 'day';
        root.dataset.tod = tod;
        var n = D.ammanNow();
        clock.querySelector('b').textContent = n.text;
        clock.querySelector('span').textContent = tod === 'night' ? 'ليل بعمّان' : tod === 'dawn' ? 'الفجر بعمّان' : tod === 'dusk' ? 'المغرب بعمّان' : 'نهار بعمّان';
        if (!map.getLayer('day')) {                              // the street map keeps its own colours
          if (map.getLayer('roads')) map.setPaintProperty('roads', 'line-color', '#E8A21A');
          return;
        }
        map.setPaintProperty('day', 'raster-brightness-max', 0.22 + 0.78 * w);
        map.setPaintProperty('day', 'raster-saturation', -0.35 * (1 - w));
        map.setPaintProperty('night', 'raster-opacity', 0.95 * (1 - w));
        map.setPaintProperty('tint', 'fill-opacity', 0.16 * gold);
        map.setPaintProperty('relief', 'hillshade-illumination-direction', s.az);
        map.setPaintProperty('relief', 'hillshade-exaggeration', 0.12 + 0.3 * w);
        map.setPaintProperty('roads', 'line-color', w < 0.5 ? '#FFD46B' : '#FFF2D2');
        map.setPaintProperty('roads-case', 'line-color', w < 0.5 ? 'rgba(255, 190, 60, .25)' : 'rgba(20, 14, 6, .55)');
      }
      setInterval(light, 60000);

      /* ---------- what the dashboard says about the crossings ---------- */
      var stateOf = {};
      function paintStates() {
        D.CROSS_ORDER.forEach(function (id) {
          var x = D.cross(id); stateOf[id] = x.state;
          api.gates[id].dataset.state = x.state;
          api.gates[id].querySelector('.m-gstate').textContent = D.CROSS_TXT[x.state];
        });
      }
      D.onSettings(paintStates);

      /* ---------- picking a route ---------- */
      var sel = null;
      function select(a, b, first, quiet) {
        sel = a && b && D.validPair(a, b) ? [a, b] : null;
        D.ORDER.forEach(function (code) {
          var on = !!sel && (code === sel[0] || code === sel[1]);
          api.cities[code].classList.toggle('on', on); api.cities[code].classList.toggle('from', !!sel && code === sel[0]);
        });
        D.CROSS_ORDER.forEach(function (id) { api.gates[id].classList.toggle('on', !!sel && D.crossingsFor(sel[0], sel[1]).indexOf(id) >= 0); });
        if (!map.getSource('sel')) return;
        if (!sel) { map.getSource('sel').setData({ type: 'FeatureCollection', features: [] }); root.classList.remove('has-route'); return; }
        var p = pathFor(a, b), color = D.tripColor(a, b);
        map.getSource('sel').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p.pts } });
        map.setPaintProperty('sel-line', 'line-color', color);
        map.setPaintProperty('sel-glow', 'line-color', color);
        root.classList.add('has-route'); root.style.setProperty('--route', color);
        if (quiet) return;
        if (opts.only || opts.follow !== false) {
          map.fitBounds(bbox(p.pts, 0.12), { padding: pad(), duration: first || reduce ? 0 : 1300, maxZoom: 9.2 });
        }
      }
      api.select = function (a, b) { pending = [a, b]; if (ready && map.getSource('sel')) select(a, b, false); };
      api.fit = function () { if (sel) select(sel[0], sel[1], false); else map.fitBounds(BOUNDS, { padding: pad(), duration: 800 }); };

      /* the real driver: a bigger vehicle with a halo and his name, gliding to each new position */
      var me = null;
      function placeMe(p) {
        var has = !!(p && p.lat != null && p.lng != null);
        root.classList.toggle('has-me', has);
        if (!has) { if (me) { me.marker.remove(); me = null; } return; }
        var to = [+p.lng, +p.lat];
        if (!me) {
          var el = document.createElement('div'); el.className = 'lm-me';
          el.innerHTML = '<span class="halo"></span><i class="car"></i><b class="tag"></b>';
          me = { el: el, at: to, hd: 0, marker: new ml.Marker({ element: el, anchor: 'center' }).setLngLat(to).addTo(map) };
        }
        var looks = LOOKS[p.veh] || LOOKS.gmc;
        me.el.querySelector('.car').innerHTML = looks[p.veh === 'car' ? 1 : 0]();
        me.el.querySelector('.tag').textContent = p.name || '';
        me.el.dataset.state = p.state || 'moving';
        var from = me.at, moved = km(from, to);
        me.hd = (p.heading != null && +p.heading >= 0) ? +p.heading : (moved > 0.05 ? bearing(from, to) : me.hd);
        me.el.querySelector('.car').style.transform = 'rotate(' + (me.hd - map.getBearing()).toFixed(1) + 'deg)';
        var t0 = performance.now(), dur = (reduce || moved > 60) ? 0 : 2200;
        (function glide(t) {
          var k = dur ? Math.min(1, (t - t0) / dur) : 1, e = k * (2 - k);
          me.marker.setLngLat([from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
          if (k < 1) requestAnimationFrame(glide);
        })(t0);
        me.at = to;
        if (opts.followDriver) map.easeTo({ center: to, duration: reduce ? 0 : 1200 });
      }
      api.setDriver = function (p) { pendingDriver = p; if (ready) placeMe(p); };
      map.on('load', function () { if (pendingDriver) placeMe(pendingDriver); });
      map.on('rotate', function () { if (me) me.el.querySelector('.car').style.transform = 'rotate(' + (me.hd - map.getBearing()).toFixed(1) + 'deg)'; });

      /* the white dashes along the chosen road move, so the road reads as a way somewhere */
      var dashSteps = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
      var dashI = 0, dashT = 0;

      /* ---------- traffic ---------- */
      var cars = [], count = opts.traffic == null ? (innerWidth < 700 ? 10 : 16) : opts.traffic, gapKm = 12, vs = 1;
      function priced(k) { return D.TYPE_ORDER.filter(function (t) { return D.price(k, t); }).map(D.vehOf); }
      function pickTrip(from) {
        if (opts.only) return Math.random() < 0.5 ? [opts.only[0], opts.only[1]] : [opts.only[1], opts.only[0]];
        var weights = { 'amm-dam': 5, 'irb-dam': 3, 'zrq-dam': 2, 'amm-bey': 3, 'dam-bey': 3, 'amm-qry': 3, 'zrq-qry': 2, 'irb-qry': 1, 'irb-bey': 1, 'zrq-bey': 1, 'dam-qry': 1, 'bey-qry': 1 };
        var keys = Object.keys(weights).filter(function (k) { return !from || k.indexOf(from) >= 0; });
        var sum = keys.reduce(function (t, k) { return t + weights[k]; }, 0), r = Math.random() * sum, k = keys[0];
        for (var i = 0; i < keys.length; i++) { r -= weights[keys[i]]; if (r <= 0) { k = keys[i]; break; } }
        var ab = k.split('-');
        if (from) return ab[0] === from ? [ab[0], ab[1]] : [ab[1], ab[0]];
        return Math.random() < 0.5 ? ab : [ab[1], ab[0]];
      }
      function dress(v) {
        var kinds = priced(D.routeKey(v.a, v.b)), pool = kinds.length ? kinds : ['gmc', 'car'];
        var roll = Math.random(), veh = roll < 0.45 ? 'gmc' : roll < 0.82 ? 'car' : 'bus';
        if (pool.indexOf(veh) < 0) veh = pool[Math.floor(Math.random() * pool.length)];
        var looks = LOOKS[veh];
        v.veh = veh; v.inner.innerHTML = looks[Math.floor(Math.random() * looks.length)]();
        v.el.dataset.veh = veh; v.speed = SPEED[veh] * (0.86 + Math.random() * 0.28);
      }
      function launch(v, from, spread) {
        var t = pickTrip(from); v.a = t[0]; v.b = t[1]; v.p = pathFor(v.a, v.b); v.dir = v.a + '>' + v.b;
        v.s = spread ? Math.random() * v.p.total * 0.9 : 0; v.passed = {}; v.q = null; v.qt = 0; v.dwell = 0; v.wait = 0;
        v.p.gates.forEach(function (g) { if (g.at < v.s) v.passed[g.id] = true; });
        dress(v);
      }
      function makeCar() {
        var el = document.createElement('div'); el.className = 'lm-veh';
        var inner = document.createElement('i'); el.appendChild(inner);
        var v = { el: el, inner: inner }; launch(v, null, true);
        v.marker = new ml.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map', anchor: 'center' }).setLngLat(pointAt(v.p, v.s).ll).addTo(map);
        return v;
      }
      for (var i = 0; i < count; i++) cars.push(makeCar());

      function rescale() {
        var z = map.getZoom(); vs = clamp(Math.pow(2, (z - 7.7) * 0.55), 0.62, 1.9);
        root.style.setProperty('--vs', vs.toFixed(3));
        var mpp = 156543.03 * Math.cos(32.6 * RAD) / Math.pow(2, z);
        gapKm = 30 * vs * mpp / 1000;
      }
      map.on('zoom', rescale); rescale();

      function step(dt, now) {
        cars.forEach(function (v) {
          if (v.wait > now) return;
          var g = null, k;
          for (k = 0; k < v.p.gates.length; k++) if (!v.passed[v.p.gates[k].id]) { g = v.p.gates[k]; break; }
          var s2 = v.s + v.speed * dt;
          if (g) {
            var st = stateOf[g.id] || 'open';
            if (!v.q) {
              var ahead = cars.filter(function (o) { return o !== v && o.q === g.id && o.dir === v.dir; }).length;
              if (s2 >= g.at - gapKm * (ahead + 0.2)) { v.q = g.id; v.qt = now + Math.random(); }
            }
            if (v.q) {
              var idx = cars.filter(function (o) { return o !== v && o.q === g.id && o.dir === v.dir && o.qt < v.qt; }).length;
              var stop = g.at - gapKm * idx;
              s2 = Math.min(s2, stop); if (s2 < v.s) s2 = v.s;
              if (idx === 0 && s2 >= g.at - 0.01) {
                if (st === 'closed') { v.dwell = 0; }
                else if (!v.dwell) v.dwell = now + (st === 'busy' ? 3800 + Math.random() * 3600 : 900 + Math.random() * 1200);
                else if (now >= v.dwell) { v.passed[g.id] = true; v.q = null; v.dwell = 0; }
              }
            }
          }
          v.s = s2;
          if (v.s >= v.p.total) { v.wait = now + 700 + Math.random() * 1400; launch(v, v.b, false); }
        });
      }
      function draw() {
        var mb = map.getBearing();
        cars.forEach(function (v) {
          var pt = pointAt(v.p, v.s), th = (pt.brg - mb) * RAD, lane = 5.5 * vs;
          v.marker.setLngLat(pt.ll); v.marker.setRotation(pt.brg);
          v.marker.setOffset([Math.cos(th) * lane, Math.sin(th) * lane]);
          v.el.classList.toggle('waiting', !!v.q && v.wait <= 0);
        });
      }
      var raf = 0, last = 0, visible = !document.hidden, onScreen = true;
      function loop(t) {
        raf = 0; if (!visible || !onScreen) return;
        var dt = last ? Math.min(0.08, (t - last) / 1000) : 0; last = t;
        step(dt, performance.now()); draw();
        dashT += dt; if (dashT > 0.07 && map.getLayer('sel-flow') && sel) { dashT = 0; dashI = (dashI + 1) % dashSteps.length; map.setPaintProperty('sel-flow', 'line-dasharray', dashSteps[dashI]); }
        raf = requestAnimationFrame(loop);
      }
      function start() { if (!raf && !reduce) { last = 0; raf = requestAnimationFrame(loop); } }
      draw();
      start();
      document.addEventListener('visibilitychange', function () { visible = !document.hidden; if (visible) start(); });
      if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; if (onScreen) start(); }).observe(root);
      window.addEventListener('resize', function () { clearTimeout(api._rs); api._rs = setTimeout(function () { map.resize(); api.fit(); }, 250); });
    }
  };
})();
