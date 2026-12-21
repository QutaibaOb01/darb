/* Builds one page per route direction (routes/amman-damascus.html …), plus sitemap.xml and robots.txt.
   Everything comes from assets/darb.js (cities, crossings, hours, starting prices, papers), so after changing
   those, run again:  node tools/build-routes.js
   The pages show the dashboard's live prices and crossing states once they load; what is written in the HTML is
   what search engines read. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const noop = () => {};
const ctx = { window: {}, document: { addEventListener: noop, currentScript: null, querySelector: () => null }, localStorage: { getItem: () => null, setItem: noop },
  navigator: {}, location: { protocol: 'https:', hostname: 'x' }, fetch: () => Promise.reject(new Error('no')), crypto: { getRandomValues: a => a }, Intl, Date, Math, JSON, URL, Promise, setInterval: noop, Blob: function () {} };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/darb.js'), 'utf8'), ctx);
const D = ctx.DARB, C = D.CITIES, SITE = D.SITE_URL;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toName = c => ({ amm: 'لعمّان', zrq: 'للزرقاء', irb: 'لإربد', dam: 'للشام', bey: 'لبيروت', qry: 'للقريات' })[c];
const fromName = c => 'من ' + C[c].name;
const NAT = { jo: 'أردني', sy: 'سوري', lb: 'لبناني', sa: 'سعودي', other: 'جنسية تانية' };
const ANCH = { sy: 'syria', lb: 'lebanon', sa: 'saudi', jo: 'jordan' };
const routes = [];
D.ORDER.forEach(a => D.destinations(a).forEach(b => routes.push([a, b])));

function page(a, b) {
  const k = D.routeKey(a, b), m = D.routeMeta(a, b), xs = D.crossingsFor(a, b), P = D.DEFAULTS.prices[k] || {}, PP = D.DEFAULTS.parcelPrices[k] || {};
  const via = xs.map(id => D.CROSSINGS[id].name).join(' ثم '), hours = D.hoursText(m.h), dest = C[b].country;
  const types = D.TYPE_ORDER.filter(t => +P[t] > 0), seat = Math.min(...['gmcSeat', 'carSeat', 'bus'].map(t => +P[t]).filter(v => v > 0));
  const title = 'سفر ' + fromName(a) + ' ' + toName(b) + ' براً: السعر والمعبر والمدة · سفّرني';
  const desc = fromName(a) + ' ' + toName(b) + ' بـ' + hours + ' عبر ' + via + '، ' + m.km + ' كم. ' + types.map(t => D.TYPES[t].name + ' من ' + P[t] + ' د.أ').join('، ') + '. حالة المعبر هلّق والأوراق المطلوبة، واحجز عالواتساب.';
  const url = SITE + D.routePage(a, b), back = D.routePage(b, a).replace('routes/', '');
  const papers = D.PAPERS[dest] || {};
  const pickups = (D.DEFAULTS.pickups[a] || []);
  const faq = [
    ['قديش بتاخد الطريق ' + fromName(a) + ' ' + toName(b) + '؟', 'من الباب للباب تقريباً ' + hours + '، والمسافة ' + m.km + ' كم عبر ' + via + '. الوقت بيزيد إذا في زحمة عالحدود، والباص أطول لأنو إجراءاته عالحدود بتاخد وقت.'],
    ['قديش سعر السفر ' + fromName(a) + ' ' + toName(b) + '؟', 'الأسعار بتبدأ من: ' + types.map(t => D.TYPES[t].name + ' ' + P[t] + ' د.أ ' + D.TYPES[t].per).join('، ') + '. السعر النهائي منأكدلك ياه عالواتساب قبل ما تدفع، وفي خصم ' + D.DEFAULTS.rtDisc + '% عالذهاب والإياب.'],
    ['من وين بتطلع السيارات ب' + C[a].name + '؟', pickups.length ? 'من نقاط معروفة متل: ' + pickups.join('، ') + '. وفيك تطلب السائق يمرق عليك عالبيت.' : 'منأكدلك نقطة الانطلاق مع الحجز، وفيك تطلب السائق يمرق عليك عالبيت.'],
    ['شو بيلزمني عالحدود؟', 'بيختلف حسب جوازك: ' + Object.keys(papers).slice(0, 3).map(n => NAT[n] + ': ' + (papers[n].li[0] || '')).join(' ') + ' التفاصيل بدليل المعابر.'],
    ['شو بصير إذا سكّر ' + (xs.length > 1 ? 'معبر عالطريق' : 'معبر ' + D.CROSSINGS[xs[0]].name) + '؟', 'منأجّلك الحجز ليوم تاني أو منرجّعلك اللي دفعته كامل. وحالة كل معبر بتتحدّث عهالصفحة أول بأول.'],
    ['بقدر أبعت غرض ' + fromName(a) + ' ' + toName(b) + '؟', 'إي. ظرف من ' + PP.env + ' د.أ، غرض صغير من ' + PP.small + ' د.أ، شنتة أو كرتونة من ' + PP.large + ' د.أ. المستلم بيوصله رابط يتابع فيه الغرض عالطريق.']
  ];
  const ld = [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(q => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'سفّرني', item: SITE }, { '@type': 'ListItem', position: 2, name: D.routeName(a, b), item: url }] }];
  const others = routes.filter(r => r[0] === a && r[1] !== b).map(r => '<li><a href="' + D.routePage(r[0], r[1]).replace('routes/', '') + '">' + esc(fromName(r[0]) + ' ' + toName(r[1])) + '</a></li>').join('');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#1F2A44">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(fromName(a) + ' ' + toName(b) + ' براً · سفّرني')}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}og.png">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="ar_JO">
<link rel="icon" href="../favicon.svg?v=2" type="image/svg+xml">
<link rel="apple-touch-icon" href="../icon-192.png?v=2">
<link rel="manifest" href="../manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Handjet:wght@500..800&family=Kufam:wght@700..900&family=Lalezar&family=Readex+Pro:wght@300..700&display=swap">
<link rel="stylesheet" href="../assets/darb.css?v=5">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
  main { padding: 36px 0 56px; }
  .crumbs { font-size: 14px; color: var(--muted); margin: 0 0 10px; }
  h1 { margin: 0 0 10px; font: 400 clamp(40px, 6vw, 70px)/1.15 var(--brand); }
  h1 i { display: inline-block; width: 16px; height: 16px; border-radius: 50%; background: ${D.tripColor(a, b)}; vertical-align: middle; margin-inline-end: 12px; }
  .lead2 { font-size: 18px; color: var(--text-2); max-width: 760px; margin: 0 0 22px; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 360px); gap: 24px; align-items: start; }
  @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
  .facts3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
  .facts3 div { padding: 14px; border-radius: 18px; background: var(--ink); color: #fff; }
  .facts3 b { display: block; font: 700 34px/1 var(--led); color: var(--lane); }
  .facts3 span { font-size: 13.5px; color: #C8D4DA; }
  table.pr { width: 100%; border-collapse: collapse; margin: 6px 0 18px; }
  table.pr td, table.pr th { padding: 11px 8px; border-bottom: 1px solid var(--line-soft); text-align: start; }
  table.pr th { color: var(--muted); font-weight: 500; font-size: 14px; }
  table.pr td b { font: 700 24px/1 var(--led); color: var(--ink); }
  .x3 { display: grid; gap: 10px; margin-bottom: 18px; }
  .x3 article { padding: 14px 16px; border-radius: 18px; background: var(--paper); border: 1.5px solid var(--line-soft); }
  .x3 h3 { margin: 0; display: flex; align-items: center; gap: 8px; font: 800 18px/1.3 var(--display); }
  .x3 .st { font: 700 18px/1 var(--led); color: var(--open); }
  .x3 [data-state="busy"] .st { color: var(--busy); } .x3 [data-state="closed"] .st { color: var(--closed); }
  .x3 p { margin: 6px 0 0; color: var(--text-2); font-size: 14.5px; }
  h2.s { margin: 26px 0 10px; font: 800 24px/1.4 var(--display); }
  .pap { display: grid; gap: 10px; }
  .pap details { padding: 12px 16px; border-radius: 14px; background: var(--paper); border: 1.5px solid var(--line-soft); }
  .pap summary { cursor: pointer; font-weight: 600; }
  .pap ul { margin: 8px 0 0; padding-inline-start: 20px; color: var(--text-2); }
  .faq details { padding: 12px 0; border-bottom: 1px solid var(--line-soft); }
  .faq summary { cursor: pointer; font-weight: 600; font-size: 17px; }
  .faq p { margin: 8px 0 0; color: var(--text-2); }
  .cta { display: grid; gap: 10px; }
  .cta .btn { width: 100%; }
  .others { margin: 0; padding-inline-start: 18px; display: grid; gap: 6px; }
</style>
</head>
<body>
<div id="sprite"></div>
<header class="top">
  <div class="wrap top-row">
    <a class="brand" href="../" aria-label="سفّرني، الصفحة الرئيسية"><img class="brand-mark" src="../assets/mark.svg" alt="" width="40" height="40"><span><span class="brand-word">سفّرني</span><span class="brand-sub">سفر بري، والأردن بالنص</span></span></a>
    <nav class="nav" aria-label="الأقسام"><a href="../#book">احجز</a><a href="../#routes">الخطوط والمعابر</a><a href="../guide.html">دليل المعابر</a><a href="../profile.html">المكاتب والسائقين</a><a href="../partners.html">اشتغل معنا</a></nav>
    <a class="wa-btn" data-wa="مرحبا سفّرني، بدي أسأل عن ${esc(D.routeName(a, b))}" href="https://wa.me/${D.DEFAULTS.wa}" target="_blank" rel="noopener"><span>احكينا</span></a>
    <button class="menu-btn" type="button" aria-label="القائمة" aria-expanded="false">☰</button>
  </div>
</header>
<main class="wrap">
  <p class="crumbs"><a href="../">سفّرني</a> ← <a href="../#routes">الخطوط</a> ← ${esc(D.routeName(a, b))}</p>
  <h1><i></i>${esc(fromName(a) + ' ' + toName(b))}</h1>
  <p class="lead2">سفر بري ${esc(fromName(a) + ' ' + toName(b))} بجمس أو سيارة عادية أو باص، مقعد أو السيارة كلها، من نقطة انطلاق أو من باب البيت. الطريق ${m.km} كم عبر ${esc(via)}، وبتاخد تقريباً ${esc(hours)}.</p>
  <div class="grid">
    <div>
      <div class="facts3">
        <div><b>${m.km}</b><span>كم</span></div>
        <div><b>${m.h[0]}–${m.h[1]}</b><span>ساعات من الباب للباب</span></div>
        <div><b data-seat>${isFinite(seat) ? seat : '—'}</b><span>د.أ للمقعد، من</span></div>
      </div>
      <h2 class="s">الأسعار (تبدأ من)</h2>
      <table class="pr"><tr><th>الطريقة</th><th>السعر</th></tr>
        ${D.TYPE_ORDER.map(t => `<tr data-row="${t}"${+P[t] > 0 ? '' : ' hidden'}><td>${esc(D.TYPES[t].name)}</td><td><b data-price="${t}">${+P[t] || ''}</b> د.أ ${esc(D.TYPES[t].per)}</td></tr>`).join('')}
        ${D.PARCEL_ORDER.map(z => `<tr><td>بعت ${esc(D.PARCELS[z].name)} (${esc(D.PARCELS[z].max)})</td><td><b data-parcel="${z}">${PP[z] || ''}</b> د.أ</td></tr>`).join('')}
      </table>
      <p style="color:var(--text-2);margin:-6px 0 18px">السعر النهائي منأكدلك ياه عالواتساب قبل ما تدفع. ذهاب وإياب بخصم <span data-rt>${D.DEFAULTS.rtDisc}</span>%. الدفع CliQ أو كاش عند الانطلاق.</p>

      <h2 class="s">${xs.length > 1 ? 'المعابر عالطريق هلّق' : 'المعبر هلّق'}</h2>
      <div class="x3">
        ${xs.map(id => `<article data-cross="${id}"><h3><i class="light" data-cross-light></i>${esc(D.CROSSINGS[id].name)} <span class="st" data-cross-text="long">مفتوح</span></h3><p>${esc(D.CROSSINGS[id].sides)}</p><p data-cross-note hidden></p><span class="waitline" data-cross-wait hidden></span><span class="wxline" data-cross-wx hidden></span><p class="when" data-cross-when style="color:var(--muted);font-size:13px"></p></article>`).join('')}
      </div>

      <h2 class="s">شو بيلزمك عالحدود ${esc(toName(b))}؟</h2>
      <div class="pap">
        ${Object.keys(papers).map(n => `<details${n === 'jo' ? ' open' : ''}><summary>${esc(papers[n].t)}</summary><ul>${papers[n].li.map(x => '<li>' + esc(x) + '</li>').join('')}</ul>${papers[n].note ? '<p class="note stop">' + esc(papers[n].note) + '</p>' : ''}</details>`).join('')}
      </div>
      <p><a href="../guide.html#${ANCH[dest]}">التفاصيل مع التواريخ والمصادر بدليل المعابر</a></p>

      ${pickups.length ? `<h2 class="s">من وين بتطلع ب${esc(C[a].name)}؟</h2><p style="color:var(--text-2)">${esc(pickups.join('، '))}. أو السائق بيمرق عليك عالبيت.</p>` : ''}

      <h2 class="s">أسئلة بتتكرر</h2>
      <div class="faq">${faq.map(q => `<details><summary>${esc(q[0])}</summary><p>${esc(q[1])}</p></details>`).join('')}</div>
    </div>
    <aside class="card cta">
      <h2 style="margin:0;font:800 22px/1.4 var(--display)">احجز ${esc(fromName(a) + ' ' + toName(b))}</h2>
      <p style="margin:0;color:var(--text-2)">اختار اليوم والطريقة، ومنأكدلك الموعد والسعر عالواتساب.</p>
      <a class="btn btn-go" href="../?from=${a}&amp;to=${b}#book">احجز رحلة</a>
      <a class="btn btn-sign" href="../?from=${a}&amp;to=${b}&amp;kind=parcel#book">بعت غرض</a>
      <a class="btn btn-quiet" href="${back}">بالعكس: ${esc(fromName(b) + ' ' + toName(a))}</a>
      <p class="wxline" id="wx" hidden></p>
      <h3 style="margin:10px 0 0;font:800 17px/1.4 var(--display)">خطوط تانية ${esc(fromName(a))}</h3>
      <ul class="others">${others}</ul>
    </aside>
  </div>
</main>
<footer class="foot"><div class="wrap"><p class="fine" style="margin-top:0;border-top:0;padding-top:0">سفّرني منصة حجز بتوصلك بمكاتب سفريات. الرحلة نفسها بيقدمها المكتب. المعلومات عن المعابر والفيزا للتوضيح وبتتغير، تأكد منها قبل السفر. <a href="../terms.html">الشروط</a>، <a href="../privacy.html">الخصوصية</a>.</p></div></footer>
<script src="../assets/darb.js?v=5"></script>
<script>
(function () {
  var D = window.DARB, k = '${k}';
  D.onSettings(function () {
    var seat = null;
    document.querySelectorAll('[data-price]').forEach(function (el) { var v = D.price(k, el.dataset.price); el.textContent = v || ''; el.closest('tr').hidden = !v; if (v && /Seat|bus/.test(el.dataset.price)) seat = seat == null ? v : Math.min(seat, v); });
    document.querySelectorAll('[data-parcel]').forEach(function (el) { var v = D.parcelPrice(k, el.dataset.parcel); el.textContent = v || '—'; });
    if (seat) document.querySelector('[data-seat]').textContent = seat;
    document.querySelector('[data-rt]').textContent = D.rtDisc();
  });
  D.onWeather(function () {
    var w = D.routeWarnings('${a}', '${b}', D.todayYMD(0)).concat(D.routeWarnings('${a}', '${b}', D.todayYMD(1)));
    var el = document.getElementById('wx'); el.hidden = !w.length; el.textContent = w.length ? w[0].text : '';
  });
  D.loadWeather();
})();
</script>
</body>
</html>
`;
}

fs.mkdirSync(path.join(ROOT, 'routes'), { recursive: true });
routes.forEach(([a, b]) => fs.writeFileSync(path.join(ROOT, D.routePage(a, b)), page(a, b)));
const today = new Date().toISOString().slice(0, 10);
const urls = ['', 'guide.html', 'profile.html', 'partners.html', 'terms.html', 'privacy.html'].concat(routes.map(([a, b]) => D.routePage(a, b)));
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => '  <url><loc>' + SITE + u + '</loc><lastmod>' + today + '</lastmod>' + (u.startsWith('routes/') ? '<changefreq>daily</changefreq>' : '') + '</url>').join('\n') + '\n</urlset>\n');
fs.writeFileSync(path.join(ROOT, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /driver.html\nDisallow: /track.html\nDisallow: /follow.html\nDisallow: /account.html\nSitemap: ' + SITE + 'sitemap.xml\n');
console.log(routes.length + ' route pages, sitemap.xml, robots.txt');
