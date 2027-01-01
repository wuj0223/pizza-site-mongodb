// 訂位 API 的位置（與網站同一個伺服器，一般不用改）
window.PIZZA_CONFIG = { endpoint: "/api/reservations" };

// 首頁「門市位置」地圖（Leaflet）。目前的座標只是示意（台北市信義區），請改成真實店址。
// 查座標：在 Google 地圖對店址按右鍵，第一行數字就是「緯度, 經度」。
window.STORE = {
  name: "披薩工坊",
  lat: 25.0330,
  lng: 121.5654,
  zoom: 16
};
