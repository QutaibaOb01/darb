/* عطريقك: the living map. Real geography (the coast, the lakes, the roads), the six cities, the three crossings
   with their lights, cars that drive the routes and wait at a crossing when it is busy or closed, and the
   light of the hour in Amman: dawn, day, dusk or night. */
(function () {
  'use strict';
  var D = window.DARB, NS = 'http://www.w3.org/2000/svg';
  var W = 607, H = 780, LON0 = 34.75, LAT0 = 34.25, KX = 202.2, KY = 240;
  function P(lat, lon) { return [+((lon - LON0) * KX).toFixed(1), +((LAT0 - lat) * KY).toFixed(1)]; }

  /* road nodes: cities, crossings and the bends between them */
  var N = {
    bey: P(33.894, 35.502), aley: P(33.808, 35.600), chtaura: P(33.820, 35.850), masnaa: P(33.690, 35.985),
    dam: P(33.513, 36.292), kisweh: P(33.360, 36.235), sanamayn: P(33.070, 36.180), daraa: P(32.700, 36.180),
    jaber: P(32.530, 36.200), ramtha: P(32.560, 36.010), irb: P(32.556, 35.850), w3: P(32.450, 36.030),
    mafraq: P(32.343, 36.208), zrq: P(32.072, 36.088), amm: P(31.954, 35.910), w1: P(31.970, 36.420),
    w2: P(32.150, 36.560), azraq: P(31.830, 36.820), omari: P(31.530, 37.120), haditha: P(31.460, 37.170), qry: P(31.332, 37.343)
  };
  var EDGES = [['bey', 'aley'], ['aley', 'chtaura'], ['chtaura', 'masnaa'], ['masnaa', 'dam'], ['dam', 'kisweh'], ['kisweh', 'sanamayn'],
    ['sanamayn', 'daraa'], ['daraa', 'jaber'], ['jaber', 'mafraq'], ['jaber', 'ramtha'], ['ramtha', 'irb'], ['irb', 'w3'], ['w3', 'mafraq'],
    ['mafraq', 'zrq'], ['zrq', 'amm'], ['zrq', 'w1'], ['w1', 'azraq'], ['mafraq', 'w2'], ['w2', 'azraq'], ['azraq', 'omari'], ['omari', 'haditha'], ['haditha', 'qry']];
  var TO_DAM = ['jaber', 'daraa', 'sanamayn', 'kisweh', 'dam'], TO_BEY = ['masnaa', 'chtaura', 'aley', 'bey'], TO_QRY = ['azraq', 'omari', 'haditha', 'qry'];
  /* each route from its first city to its second, in the order of D.ORDER */
  var SEQ = {
    'amm-dam': ['amm', 'zrq', 'mafraq'].concat(TO_DAM), 'zrq-dam': ['zrq', 'mafraq'].concat(TO_DAM), 'irb-dam': ['irb', 'ramtha'].concat(TO_DAM),
    'amm-bey': ['amm', 'zrq', 'mafraq'].concat(TO_DAM, TO_BEY), 'zrq-bey': ['zrq', 'mafraq'].concat(TO_DAM, TO_BEY), 'irb-bey': ['irb', 'ramtha'].concat(TO_DAM, TO_BEY),
    'amm-qry': ['amm', 'zrq', 'w1'].concat(TO_QRY), 'zrq-qry': ['zrq', 'w1'].concat(TO_QRY), 'irb-qry': ['irb', 'w3', 'mafraq', 'w2'].concat(TO_QRY),
    'dam-bey': ['dam'].concat(TO_BEY), 'dam-qry': TO_DAM.slice().reverse().concat(['mafraq', 'w2'], TO_QRY),
    'bey-qry': TO_BEY.slice().reverse().concat(TO_DAM.slice().reverse(), ['mafraq', 'w2'], TO_QRY)
  };
  var GATES = { jaber: 'jaber', masnaa: 'masnaa', omari: 'omari' };
  var LABEL = {   // which side of the dot each name sits on
    bey: { dx: -14, dy: 6, a: 'end' }, dam: { dx: 14, dy: 6, a: 'start' }, irb: { dx: -14, dy: 6, a: 'end' },
    zrq: { dx: 14, dy: 8, a: 'start' }, amm: { dx: -14, dy: 8, a: 'end' }, qry: { dx: 0, dy: 34, a: 'middle' }
  };
  var GATE_LABEL = { masnaa: { dx: -14, dy: 18, a: 'end' }, jaber: { dx: 16, dy: 5, a: 'start' }, omari: { dx: -16, dy: 4, a: 'end' } };

  /* the Mediterranean coast from north to south, then the land closes to the east */
  var COAST = [[34.25, 35.67], [34.12, 35.64], [33.98, 35.61], [33.90, 35.47], [33.83, 35.48], [33.56, 35.37], [33.27, 35.19], [33.09, 35.11],
    [32.92, 35.07], [32.82, 34.98], [32.70, 34.94], [32.50, 34.89], [32.20, 34.82], [32.00, 34.76], [31.80, 34.65]].map(function (c) { return P(c[0], c[1]); });
  function poly(pts) { return 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join('L') + 'Z'; }
  function line(pts) { return 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join('L'); }
  /* a soft closed shape through points (for lakes and hills) */
  function blob(pts) {
    var n = pts.length, d = '';
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      if (!i) d += 'M' + p1[0] + ' ' + p1[1];
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += 'C' + c1[0].toFixed(1) + ' ' + c1[1].toFixed(1) + ' ' + c2[0].toFixed(1) + ' ' + c2[1].toFixed(1) + ' ' + p2[0] + ' ' + p2[1];
    }
    return d + 'Z';
  }
  function ll(list) { return list.map(function (c) { return P(c[0], c[1]); }); }

  /* colours that change with the hour come from CSS variables, which only work through style, not attributes */
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) {
      var v = attrs[k]; if (v == null) continue;
      if (typeof v === 'string' && v.indexOf('var(') === 0) e.style.setProperty(k, v); else e.setAttribute(k, v);
    }
    if (parent) parent.appendChild(e);
    return e;
  }

  /* polyline geometry for moving things along a route */
  function geom(names) {
    var pts = names.map(function (n) { return N[n]; }), cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { names: names, pts: pts, cum: cum, total: cum[cum.length - 1] };
  }
  function at(g, s) {
    s = Math.max(0, Math.min(g.total, s));
    var i = 1; while (i < g.cum.length - 1 && g.cum[i] < s) i++;
    var a = g.pts[i - 1], b = g.pts[i], seg = g.cum[i] - g.cum[i - 1] || 1, t = (s - g.cum[i - 1]) / seg;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI };
  }
  function seqFor(a, b) { var k = D.routeKey(a, b), s = SEQ[k].slice(); return k.indexOf(a) === 0 ? s : s.reverse(); }

  function Map(root, opts) {
    opts = opts || {};
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.classList.add('map');
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.label || 'خريطة الخطوط: عمّان والزرقاء وإربد والشام وبيروت والقريات، والمعابر بينها', direction: 'ltr' });
    root.appendChild(svg);
    var defs = el('defs', {}, svg);
    var sea = el('linearGradient', { id: 'm-sea', x1: 0, y1: 0, x2: 1, y2: 0.4 }, defs);
    el('stop', { offset: 0, 'stop-color': 'var(--m-sea)' }, sea); el('stop', { offset: 1, 'stop-color': 'var(--m-sea2)' }, sea);
    var sky = el('linearGradient', { id: 'm-sky', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': 'var(--m-sky)', 'stop-opacity': 1 }, sky); el('stop', { offset: 0.55, 'stop-color': 'var(--m-sky)', 'stop-opacity': 0 }, sky);
    var waves = el('pattern', { id: 'm-waves', width: 26, height: 12, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M0 8 Q6.5 3 13 8 T26 8', fill: 'none', stroke: 'var(--m-wave)', 'stroke-width': 1.1 }, waves);
    var sand = el('pattern', { id: 'm-sand', width: 9, height: 9, patternUnits: 'userSpaceOnUse' }, defs);
    el('circle', { cx: 2, cy: 2, r: 0.9, fill: 'var(--m-grain)' }, sand); el('circle', { cx: 6.5, cy: 6.5, r: 0.7, fill: 'var(--m-grain)' }, sand);
    var glow = el('filter', { id: 'm-glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feGaussianBlur', { stdDeviation: 3.2, result: 'b' }, glow);
    var mg = el('feMerge', {}, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);

    /* ---------- the ground ---------- */
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#m-sea)' }, svg);
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#m-waves)', class: 'm-waves' }, svg);
    var land = [[W + 20, -20], [COAST[0][0], -20]].concat(COAST, [[-30, COAST[COAST.length - 1][1] + 20], [-30, H + 20], [W + 20, H + 20]]);
    el('path', { d: poly(land), fill: 'var(--m-land)' }, svg);
    el('path', { d: poly(land), fill: 'url(#m-sand)' }, svg);
    var relief = el('g', { fill: 'var(--m-relief)' }, svg);
    el('path', { d: blob(ll([[34.25, 35.98], [34.10, 36.05], [33.80, 35.80], [33.45, 35.55], [33.35, 35.48], [33.55, 35.62], [33.90, 35.72], [34.15, 35.80]])) }, relief);   // Mount Lebanon
    el('path', { d: blob(ll([[34.20, 36.45], [34.00, 36.38], [33.75, 36.12], [33.45, 35.92], [33.36, 35.82], [33.50, 35.86], [33.80, 36.05], [34.08, 36.28]])) }, relief);   // Anti-Lebanon and Hermon
    [[[32.85, 36.62], [32.70, 36.80], [32.55, 36.78], [32.60, 36.58]], [[32.45, 36.95], [32.30, 37.20], [32.12, 37.18], [32.25, 36.92]], [[32.05, 37.30], [31.92, 37.48], [31.80, 37.40], [31.95, 37.22]]].forEach(function (b) {
      el('path', { d: blob(ll(b)), fill: 'var(--m-basalt)' }, relief);   // the black basalt of the harra, in patches
    });
    var dunes = el('g', { fill: 'none', stroke: 'var(--m-dune)', 'stroke-width': 2, 'stroke-linecap': 'round' }, svg);
    [[31.20, 36.95], [31.12, 37.10], [31.25, 37.58], [31.05, 37.40], [31.40, 37.62], [31.62, 37.40], [30.98, 36.70]].forEach(function (c) {
      var p = P(c[0], c[1]); el('path', { d: 'M' + (p[0] - 14) + ' ' + p[1] + ' q14 -9 28 0' }, dunes);
    });
    var water = el('g', { fill: 'var(--m-water)' }, svg);
    el('path', { d: blob(ll([[32.90, 35.60], [32.86, 35.65], [32.76, 35.64], [32.72, 35.59], [32.80, 35.54], [32.88, 35.55]])) }, water);   // Lake Tiberias
    el('path', { d: blob(ll([[31.78, 35.55], [31.60, 35.59], [31.35, 35.57], [31.15, 35.48], [31.05, 35.42], [31.25, 35.42], [31.50, 35.47], [31.72, 35.50]])) }, water);   // the Dead Sea
    el('path', { d: line(ll([[32.71, 35.57], [32.55, 35.58], [32.38, 35.56], [32.20, 35.57], [32.00, 35.53], [31.80, 35.55]])), fill: 'none', stroke: 'var(--m-water)', 'stroke-width': 2 }, svg);   // the Jordan river
    var names = el('g', { class: 'm-geo' }, svg);
    [['البحر المتوسط', 33.05, 34.98, -74], ['البحر الميت', 31.42, 35.33, -80], ['بادية الشام', 33.05, 37.15, 0], ['وادي السرحان', 31.05, 37.05, 0]].forEach(function (g) {
      var p = P(g[1], g[2]); var t = el('text', { x: p[0], y: p[1], 'text-anchor': 'middle', transform: g[3] ? 'rotate(' + g[3] + ' ' + p[0] + ' ' + p[1] + ')' : null }, names); t.textContent = g[0];
    });

    /* ---------- roads ---------- */
    var roads = el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    var casing = el('g', { stroke: 'var(--m-road-case)', 'stroke-width': 7 }, roads), paint = el('g', { stroke: 'var(--m-road)', 'stroke-width': 3.4, class: 'm-roadpaint' }, roads);
    EDGES.forEach(function (e) { var d = 'M' + N[e[0]].join(' ') + 'L' + N[e[1]].join(' '); el('path', { d: d }, casing); el('path', { d: d }, paint); });
    var hi = el('g', { class: 'm-route', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    var hiBase = el('path', { 'stroke-width': 8 }, hi), hiFlow = el('path', { 'stroke-width': 3, stroke: '#fff', 'stroke-dasharray': '2 12', class: 'm-flow' }, hi);

    /* ---------- crossings ---------- */
    var gatesG = el('g', { class: 'm-gates' }, svg), gateEls = {};
    Object.keys(GATES).forEach(function (id) {
      var p = N[GATES[id]], L = GATE_LABEL[id];
      var g = el('g', { class: 'm-gate', 'data-gate': id, transform: 'translate(' + p[0] + ' ' + p[1] + ')' }, gatesG);
      el('circle', { r: 15, class: 'm-pulse' }, g);
      el('rect', { x: -9, y: -9, width: 18, height: 18, rx: 5, class: 'm-booth' }, g);
      el('circle', { r: 5, class: 'm-lamp' }, g);
      var t = el('text', { x: L.dx, y: L.dy, 'text-anchor': L.a, class: 'm-gname' }, g); t.textContent = D.CROSSINGS[id].name;
      var s = el('text', { x: L.dx, y: L.dy + 15, 'text-anchor': L.a, class: 'm-gstate' }, g);
      gateEls[id] = { g: g, state: s };
    });

    /* ---------- cities ---------- */
    var citiesG = el('g', { class: 'm-cities' }, svg), cityEls = {};
    D.ORDER.forEach(function (code) {
      var c = D.CITIES[code], p = N[code], L = LABEL[code];
      var g = el('g', { class: 'm-city', 'data-city': code, transform: 'translate(' + p[0] + ' ' + p[1] + ')', tabindex: opts.onPick ? 0 : null, role: opts.onPick ? 'button' : null, 'aria-label': opts.onPick ? 'اختار ' + c.name : null }, citiesG);
      el('circle', { r: 22, class: 'm-hit' }, g);
      el('circle', { r: 13, class: 'm-halo' }, g);
      el('circle', { r: 7, class: 'm-dot' }, g);
      var t = el('text', { x: L.dx, y: L.dy, 'text-anchor': L.a, class: 'm-cname' }, g); t.textContent = c.name;
      var s = el('text', { x: L.dx, y: L.dy + 21, 'text-anchor': L.a, class: 'm-ccountry' }, g); s.textContent = D.COUNTRIES[c.country];
      cityEls[code] = g;
      if (opts.onPick) {
        g.addEventListener('click', function () { opts.onPick(code); });
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick(code); } });
      }
    });

    /* ---------- traffic ---------- */
    var carsG = el('g', { class: 'm-cars' }, svg);
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#m-sky)', class: 'm-sky', 'pointer-events': 'none' }, svg);

    var sel = null, cars = [], stateOf = {};
    function gateState(id) { return stateOf[id] || 'open'; }
    function pickRoute(from) {
      var only = opts.only;
      if (only) return Math.random() < 0.5 ? [only[0], only[1]] : [only[1], only[0]];
      var a = from || D.ORDER[Math.floor(Math.random() * D.ORDER.length)], ds = D.destinations(a);
      return [a, ds[Math.floor(Math.random() * ds.length)]];
    }
    function launch(car, from, start) {
      var r = pickRoute(from), g = geom(seqFor(r[0], r[1]));
      car.from = r[0]; car.to = r[1]; car.g = g; car.s = start ? Math.random() * g.total * 0.85 : 0; car.passed = {}; car.wait = 0;
      car.gates = g.names.map(function (n, i) { return GATES[n] ? { id: n, at: g.cum[i] } : null; }).filter(Boolean);
      car.speed = 26 + Math.random() * 16;
      car.body.setAttribute('fill', D.tripColor(r[0], r[1]));
    }
    function makeCar() {
      var g = el('g', { class: 'm-car' }, carsG);
      el('path', { d: 'M5 -3 L22 -9 L22 9 L5 3 Z', class: 'm-beam' }, g);
      var body = el('rect', { x: -6, y: -3.6, width: 12, height: 7.2, rx: 2.2, class: 'm-body' }, g);
      var car = { el: g, body: body }; launch(car, null, true); return car;
    }
    var count = opts.traffic == null ? 10 : opts.traffic;
    for (var i = 0; i < count; i++) cars.push(makeCar());

    function step(dt) {
      var now = performance.now();
      cars.forEach(function (c) {
        if (c.wait > now) return;
        var ahead = null;
        for (var k = 0; k < c.gates.length; k++) if (!c.passed[c.gates[k].id] ) { ahead = c.gates[k]; break; }
        var s2 = c.s + c.speed * dt;
        if (ahead) {
          var st = gateState(ahead.id);
          if (st === 'closed') {
            /* queue up before a closed crossing */
            var waiting = cars.filter(function (o) { return o !== c && o.stopAt === ahead.id && o.dirKey === c.from + c.to; }).length;
            var stop = ahead.at - 12 - Math.min(waiting, 4) * 9;
            if (s2 >= stop) { s2 = Math.max(c.s, stop); c.stopAt = ahead.id; c.dirKey = c.from + c.to; }
          } else {
            c.stopAt = null;
            if (s2 >= ahead.at) { s2 = ahead.at; c.passed[ahead.id] = true; c.wait = now + (st === 'busy' ? 1800 + Math.random() * 1600 : 380); }
          }
        }
        c.s = s2;
        if (c.s >= c.g.total) { c.wait = now + 600 + Math.random() * 900; var arrived = c.to; launch(c, arrived, false); }
      });
    }
    function draw() {
      cars.forEach(function (c) { var p = at(c.g, c.s); c.el.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ') rotate(' + p.ang.toFixed(0) + ')'); });
    }
    var raf = 0, last = 0, visible = true, onScreen = true;
    function loop(t) {
      raf = 0; if (!visible || !onScreen) return;
      var dt = last ? Math.min(0.08, (t - last) / 1000) : 0; last = t;
      step(dt); draw(); raf = requestAnimationFrame(loop);
    }
    function start() { if (!raf && count && !reduce) { last = 0; raf = requestAnimationFrame(loop); } }
    draw();
    if (!reduce) start();
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; if (visible) start(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; if (onScreen) start(); }).observe(root);

    /* ---------- the light of the hour, and a clock ---------- */
    var clock = document.createElement('div'); clock.className = 'm-clock'; clock.setAttribute('aria-hidden', 'true');
    clock.innerHTML = '<b></b><span>بتوقيت عمّان</span>';
    root.appendChild(clock);
    function tick() {
      var n = D.ammanNow(), q = new URLSearchParams(location.search).get('tod');
      root.dataset.tod = /^(dawn|day|dusk|night)$/.test(q || '') ? q : D.timeOfDay(n.h);
      clock.querySelector('b').textContent = n.text;
    }
    tick(); setInterval(tick, 20000);
    if (opts.legend !== false) {
      var legend = document.createElement('div'); legend.className = 'm-legend'; legend.setAttribute('aria-hidden', 'true');
      legend.innerHTML = '<span><i class="light open"></i>مفتوح</span><span><i class="light busy"></i>زحمة</span><span><i class="light closed"></i>مسكّر</span>';
      root.appendChild(legend);
    }

    /* ---------- what the dashboard says about the crossings ---------- */
    function paintStates(s) {
      Object.keys(GATES).forEach(function (id) {
        var x = D.cross(id); stateOf[id] = x.state;
        gateEls[id].g.setAttribute('data-state', x.state);
        gateEls[id].state.textContent = D.CROSS_TXT[x.state];
      });
    }
    D.onSettings(paintStates);

    function select(a, b) {
      sel = a && b && D.validPair(a, b) ? [a, b] : null;
      D.ORDER.forEach(function (code) { cityEls[code].classList.toggle('on', !!sel && (code === sel[0] || code === sel[1])); cityEls[code].classList.toggle('from', !!sel && code === sel[0]); });
      Object.keys(gateEls).forEach(function (id) { gateEls[id].g.classList.toggle('on', !!sel && D.crossingsFor(sel[0], sel[1]).indexOf(id) >= 0); });
      if (!sel) { hi.style.display = 'none'; root.classList.remove('has-route'); return; }
      var d = line(seqFor(a, b).map(function (n) { return N[n]; }));
      hiBase.setAttribute('d', d); hiFlow.setAttribute('d', d);
      hiBase.setAttribute('stroke', D.tripColor(a, b));
      hi.style.display = ''; root.classList.add('has-route');
      root.style.setProperty('--route', D.tripColor(a, b));
    }
    return { select: select, svg: svg, cities: cityEls, gates: gateEls };
  }

  D.Map = Map;
})();
