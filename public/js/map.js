/* 首頁「門市位置」地圖：Leaflet + OpenStreetMap。座標在 config.js 的 STORE。 */
(function () {
  var box = document.getElementById('storeMap');
  if (!box) return;
  var S = window.STORE || {};
  var lat = Number(S.lat), lng = Number(S.lng);
  if (!isFinite(lat) || !isFinite(lng)) { lat = 25.033; lng = 121.5654; }
  var zoom = Math.min(19, Math.max(3, Number(S.zoom) || 16));
  var name = String(S.name || '門市');

  var nav = document.getElementById('mapnav');
  var osm = 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lng + '#map=' + zoom + '/' + lat + '/' + lng;
  if (nav) nav.href = 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng;

  function fallback() {
    box.textContent = '';
    var p = document.createElement('p');
    p.className = 'storemap-fallback';
    p.appendChild(document.createTextNode('地圖暫時無法載入。'));
    var a = document.createElement('a');
    a.href = osm; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '在 OpenStreetMap 開啟';
    p.appendChild(a);
    box.appendChild(p);
  }

  function start() {
    if (!window.L) { fallback(); return; }
    var L = window.L;
    try {
      box.textContent = '';
      var map = L.map(box, {
        center: [lat, lng], zoom: zoom,
        scrollWheelZoom: false,          // 捲動頁面時不要被地圖攔走
        dragging: !L.Browser.mobile,     // 手機上單指拖曳保留給頁面捲動
        tap: false
      });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者'
      }).addTo(map);
      var icon = L.divIcon({ className: '', html: '<div class="pin"><b></b><i></i></div>', iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -32] });
      var pop = document.createElement('div');
      pop.textContent = name;
      L.marker([lat, lng], { icon: icon, title: name, alt: name }).addTo(map).bindPopup(pop).openPopup();
      // 點一下地圖後才開放滾輪縮放；移開後關閉
      box.addEventListener('click', function () { map.scrollWheelZoom.enable(); });
      box.addEventListener('mouseleave', function () { map.scrollWheelZoom.disable(); });
      // 版面尚未穩定（開場動畫、字型載入）時，地圖尺寸可能算錯
      window.addEventListener('load', function () { map.invalidateSize(); });
      window.addEventListener('resize', function () { map.invalidateSize(); });
    } catch (e) { fallback(); }
  }

  // 捲到頁尾附近才建立地圖，省下首屏的網路與運算
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); }
    }, { rootMargin: '400px' });
    io.observe(box);
  } else start();
})();
