/* عطريقك: a trip while it is on the road, for the traveller's page and for the family's link.
   Reads the live record (by its secret key) every few seconds, shows who is driving, in what, with which plate
   and for which office, where he is now, how much road is left and roughly when they arrive, and moves the
   driver on the map. No names of travellers, no numbers, no prices: the family's link can be passed around. */
(function () {
  'use strict';
  var D = window.DARB;
  var VEH_SIDE = {
    gmc: '<svg viewBox="0 0 64 30" aria-hidden="true"><path fill="currentColor" d="M2 21.5v-7c0-1.7 1.1-3.1 2.8-3.5l6.6-1.5L17 3.6C18 2.6 19.3 2 20.7 2H57c2.8 0 5 2.2 5 5v14.5c0 1.4-1.1 2.5-2.5 2.5h-55C3.1 24 2 22.9 2 21.5z"/><path fill="#fff" opacity=".85" d="M13.6 9.8l5.6-5.4h8.6v5.4zM30 4.4h12.5v5.4H30zM44.8 4.4h12.4v5.4H44.8z"/><circle cx="15" cy="24" r="5" fill="#15191B" stroke="#fff" stroke-width="1.6"/><circle cx="49" cy="24" r="5" fill="#15191B" stroke="#fff" stroke-width="1.6"/></svg>',
    car: '<svg viewBox="0 0 64 30" aria-hidden="true"><path fill="currentColor" d="M2 21v-3.6c0-1.5 1-2.8 2.5-3.2l9-2.3 6.6-6C21.3 4.7 22.8 4 24.5 4H40c1.6 0 3.1.6 4.2 1.8l5.6 5.9 8.6 1.6c2 .4 3.6 2.2 3.6 4.3V21c0 1.7-1.3 3-3 3H5c-1.7 0-3-1.3-3-3z"/><path fill="#fff" opacity=".85" d="M16.6 11.6l5.4-5h7.6v5zM31.8 6.6h7.8c1 0 1.9.4 2.6 1.1l3.6 3.9H31.8z"/><circle cx="14" cy="24" r="4.8" fill="#15191B" stroke="#fff" stroke-width="1.6"/><circle cx="50" cy="24" r="4.8" fill="#15191B" stroke="#fff" stroke-width="1.6"/></svg>',
    bus: '<svg viewBox="0 0 64 30" aria-hidden="true"><path fill="currentColor" d="M2 21V5.5C2 3.6 3.6 2 5.5 2H59c1.7 0 3 1.3 3 3v16c0 1.7-1.3 3-3 3H5c-1.7 0-3-1.3-3-3z"/><path fill="#fff" opacity=".85" d="M3.8 4.6h4.6v8.6H3.8zM10.4 4.6h6v6.2h-6zM18.2 4.6h6v6.2h-6zM26 4.6h6v6.2h-6zM33.8 4.6h6v6.2h-6zM41.6 4.6h6v6.2h-6zM49.4 4.6h6v6.2h-6z"/><rect x="2" y="13.6" width="60" height="2.4" fill="#FFB627"/><circle cx="13" cy="24" r="4.7" fill="#15191B" stroke="#fff" stroke-width="1.6"/><circle cx="51" cy="24" r="4.7" fill="#15191B" stroke="#fff" stroke-width="1.6"/></svg>'
  };
  var STALE = 6 * 60 * 1000;          // no news for six minutes while moving: say so, the signal is weak near the borders

  function vehName(v) { return (D.VEHICLES[v] || {}).name || ''; }
  function followUrl(tk) { return D.SITE_URL + 'follow.html#' + tk; }

  /* opts: map (a LiveMap), share (show the family link), onData(live) */
  D.LiveTrip = function (root, tk, opts) {
    opts = opts || {};
    var last = null, timer = 0, ticker = 0, sig = '';
    root.classList.add('livetrip');

    function paint(L) {
      var status = L ? L.status : '', ok = L && L.ok && L.driverName, st = (L && L.state) || 'waiting';
      if (ok && status === 'done') st = 'arrived';                       /* Darb marked it done, the phone may not have */
      var moving = ok && st === 'moving' && L.lat != null, rolling = ok && !moving && st !== 'arrived' && (st === 'moving' || status === 'onway');
      root.hidden = false;
      root.dataset.state = !L ? 'none' : status === 'cancelled' ? 'cancelled' : !ok ? 'pending' : st;
      var h = '';
      if (!L || status === 'cancelled') {
        h = '<div class="lt-head"><h2>' + (status === 'cancelled' ? 'هالرحلة انلغت' : 'لسا ما في رحلة عالطريق') + '</h2></div>';
      } else if (!ok) {
        h = '<div class="lt-head"><span class="lt-dot wait"></span><h2>بنرتّب السائق</h2></div>' +
          '<p class="lt-line">أول ما يقبل سائق الرحلة بيطلع هون اسمه وسيارته ورقمها، ولما ينطلق بتشوفوه عالخريطة.</p>';
      } else {
        h = '<div class="lt-driver">' +
          '<span class="lt-veh" data-veh="' + D.esc(L.veh || 'gmc') + '">' + (VEH_SIDE[L.veh] || VEH_SIDE.gmc) + '</span>' +
          '<div class="lt-who"><b class="lt-name">' + D.esc(L.driverName) + '</b><span>' + D.esc(vehName(L.veh)) + ' · ' + (L.office ? D.esc(L.office) : 'سائق عمومي') + '</span></div>' +
          (L.plate ? '<span class="lt-plate" aria-label="رقم السيارة"><small>رقم السيارة</small><b>' + D.esc(L.plate) + '</b></span>' : '') +
          '</div>';
        if (st === 'arrived') {
          h += '<div class="lt-head"><span class="lt-dot done"></span><h2>وصلوا بالسلامة</h2></div>' + (L.at && L.state === 'arrived' ? '<p class="lt-line">وصلت الرحلة ' + D.esc(D.agoText(+L.at)) + '.</p>' : '');
        } else if (moving) {
          var pr = D.routeProgress ? D.routeProgress(L.fromCity, L.toCity, +L.lng, +L.lat) : null, eta = pr ? D.etaMinutes(pr.left, pr.ahead) : null;
          var stale = L.at && Date.now() - +L.at > STALE;
          h += '<div class="lt-head"><span class="lt-dot ' + (stale ? 'stale' : 'go') + '"></span><h2>' + (stale ? 'آخر موقع وصلنا' : 'عالطريق هلّق') + '</h2><span class="lt-ago" data-at="' + (+L.at || 0) + '">' + (L.at ? D.esc(D.agoText(+L.at)) : '') + '</span></div>';
          if (pr) {
            h += '<div class="lt-nums"><div><b class="num">' + Math.round(pr.left) + '</b><span>كم باقيين</span></div>' +
              (eta != null ? '<div><b class="num">' + D.esc(D.clockIn(eta)) + '</b><span>الوصول تقريباً</span></div>' : '<div><b>؟</b><span>معبر مسكّر عالطريق</span></div>') +
              '<div><b class="num">' + Math.round(pr.along) + '</b><span>كم مشيوا</span></div></div>';
            var nextG = pr.ahead[0];
            h += '<p class="lt-line">' + (nextG ? 'المعبر الجاي: <b>' + D.esc(D.CROSSINGS[nextG].name) + '</b>، ' + D.esc(D.CROSS_LONG[D.cross(nextG).state]) + '.' : 'خلصوا المعابر، باقي الطريق للوصول.') +
              (eta != null ? ' الوقت تقريبي، وبيحسب انتظار المعابر حسب حالتها هلّق.' : '') + '</p>';
          }
          if (stale) h += '<p class="lt-line warn">ما وصلنا موقع جديد من شوي. عالحدود وبالبرية التغطية بتضعف، وبيرجع لحاله أول ما يلقط.</p>';
        } else if (rolling) {
          h += '<div class="lt-head"><span class="lt-dot go"></span><h2>انطلقوا</h2></div><p class="lt-line">أول ما يوصلنا موقع السائق بيطلع عالخريطة، مع قديش باقي وإيمتى بيوصلوا تقريباً.</p>';
        } else {
          h += '<div class="lt-head"><span class="lt-dot ready"></span><h2>السائق جاهز</h2></div><p class="lt-line">' + (L.depart ? 'الانطلاق ' + D.esc(L.depart) + '. ' : '') + 'أول ما ينطلق بيطلع عالخريطة وبتشوفوا وين صار.</p>';
        }
      }
      if (opts.share && L && status !== 'cancelled') {
        var txt = 'تابعوا رحلتي مع عطريقك ' + D.routeName(L.fromCity, L.toCity) + ': من هالرابط بتشوفوا مين السائق ووين صار وإيمتى بوصل. ' + followUrl(tk);
        h += '<div class="lt-share"><a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(txt) + '">خلّي أهلك يتابعوا</a>' +
          '<button class="btn btn-quiet" type="button" data-copy="' + D.esc(followUrl(tk)) + '">انسخ الرابط</button></div>';
      }
      root.innerHTML = h;
      if (opts.map && opts.map.setDriver) opts.map.setDriver(moving || (ok && st === 'arrived' && L.lat != null) ? { lat: +L.lat, lng: +L.lng, heading: L.heading, name: L.driverName, veh: L.veh, state: st } : null);
      if (opts.onData) opts.onData(L);
    }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-copy]'); if (!b) return;
      var t = b.dataset.copy;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { D.toast('انتسخ الرابط'); }).catch(function () { D.toast(t, 6000); });
    });
    function load() {
      D.getDoc('live/' + tk).then(function (L) {
        var s = JSON.stringify(L);
        if (s !== sig) { sig = s; last = L; paint(L); }
      }).catch(function () { });
    }
    function every() { if (document.visibilityState === 'visible') load(); }
    load();
    timer = setInterval(every, 15000);
    /* the "how long ago" and the arrival time keep moving between reads */
    ticker = setInterval(function () { if (last) paint(last); }, 30000);
    document.addEventListener('visibilitychange', every);
    return { reload: load, stop: function () { clearInterval(timer); clearInterval(ticker); document.removeEventListener('visibilitychange', every); }, get data() { return last; } };
  };
  D.followUrl = followUrl;
})();
