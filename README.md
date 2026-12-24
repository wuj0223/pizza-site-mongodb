# 披薩工坊網站（MongoDB 版）

網站和訂位 API 在同一個 Node.js 伺服器上，訂位資料存進 MongoDB 的 `pizza.reservations` 集合。
瀏覽器不能直接連 MongoDB，所以中間要有這個伺服器；任何人用網址進來都能訂位。

## 資料夾
- `server.js` 伺服器（提供網站與訂位 API）
- `public/` 網站檔案（所有檔名都是小寫，部署到 Linux 主機不會出問題），結構如下：

```
public/
├─ index.html      首頁
├─ menu.html       菜單頁：口味分類篩選 + 完整菜單圖片
├─ builder.html    3D 披薩工坊（只有版面）
├─ reserve.html    線上訂位頁
├─ config.js       訂位 API 位置（window.PIZZA_CONFIG.endpoint）
├─ styles.css      全站共用：色彩變數、導覽列、按鈕、頁尾、選項鈕
├─ home.css        首頁：主視覺、招牌區、Bootstrap 輪播
├─ home-motion.css / home-motion.js   首頁開場：雙門滾動拉開（GSAP + ScrollTrigger）
├─ oven-door-left.png / oven-door-right.png   開場用的烤箱門圖（可直接換成你自己的圖，檔名不變）
├─ menu.css / menu.js          菜單頁樣式與篩選
├─ builder.css / builder.js    3D 工坊樣式與程式（Three.js）
├─ reserve.css / reserve.js    訂位頁樣式與程式
└─ img/            圖片
```

改配料或價格：改 `builder.js` 最上面的 `CRUSTS`、`MEATS`、`VEG`。
改經典配方：改 `builder.js` 的 `PRESETS`（面板上顯示哪四顆由 `QUICK` 決定）。
改顏色：改 `styles.css` 最上面的色彩變數。

### 網站功能小抄
- 3D 工坊：`builder.html?preset=hawaiian` 會直接套用配方（菜單頁的「在 3D 工坊試配」就是用這個）。「帶入訂位備註」把客製內容存進 `sessionStorage` 後跳到訂位頁，由 `reserve.js` 填入備註欄。
- 訂位頁：進頁面會先呼叫 `GET /api/health`，超過 3.5 秒沒回應就顯示「伺服器正在喚醒中」。送出超過 4 秒按鈕會改成「正在喚醒伺服器並送出…」。送出失敗後重送，只要內容沒變就沿用同一個訂位代號，伺服器會當成同一筆，不會重複訂位。
- 訂位成功畫面有「複製訂位代號」和「列印／存成 PDF」，列印時只會印出憑證卡。
- 「查詢／取消訂位」輸入代號 + 手機即可，不必是當初訂位的那台裝置。

### 首頁開場動畫
- 一進首頁會看到兩扇烤箱門，向下滾動就會往兩側拉開，露出主頁；往回捲到最上面，門會再關起來。右下角「略過開場」可直接跳過。
- 想換門的圖片：用同樣檔名覆蓋 `oven-door-left.png`、`oven-door-right.png`。建議各 1000×1500 左右，把手或接縫畫在靠中線的那一側，圖片會以 `object-fit: cover` 填滿各 50% 的畫面。
- 想調整速度：捲動距離是 `home-motion.css` 裡 `#oven-scroll-spacer` 的高度（預設 100vh，調大會拉長開門過程），平滑程度是 `home-motion.js` 的 `scrub: 1`。
- 保險機制：GSAP 載入失敗、載入超過 6 秒，或使用者開啟「減少動態」時，整個開場會自動關閉，網站照常使用，門不會擋住畫面。
- 只有 `index.html` 使用這些檔案，3D 工坊不受影響。

### API 一覽
| 路由 | 說明 |
|---|---|
| `GET /api/health` | 回傳 `{ ok: true, status: "awake" }`，不查資料庫 |
| `POST /api/reservations` | 新增訂位 |
| `POST /api/reservations/lookup` | 用 `code` + `phone` 查詢，回傳訂位內容（不含手機號碼） |
| `POST /api/reservations/cancel` | 用 `code` + `phone` 取消 |

### 關於 Three.js
`builder.html` 目前從 cdnjs 載入 Three.js r128（加了 `defer`）。若想改成放在自己的網站裡：下載 https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js 存成 `public/three.min.js`，再把 `builder.html` 裡那行的 `src` 改成 `three.min.js`。程式需要的是 r128，換成其他版本可能會壞。
- `package.json`　`.env.example`

## 一、準備 MongoDB（免費的 Atlas）
1. 到 mongodb.com/atlas 註冊，建立免費叢集（M0）。
2. Database Access：新增一個資料庫使用者（記下帳號、密碼）。
3. Network Access：新增 IP。部署到雲端主機時，先填 `0.0.0.0/0`（允許所有來源）。
4. Connect → Drivers → 複製連線字串，把 `<password>` 換成你的密碼。
   （你也可以用自己電腦上的 MongoDB：`mongodb://localhost:27017`）

## 二、在自己的電腦跑跑看
需要 Node.js 18 以上。

    npm install
    cp .env.example .env     # 用編輯器打開 .env，貼上 MONGODB_URI
    npm start

打開 http://localhost:3000 ，到「線上訂位」送出一筆，再去 Atlas 的 Browse Collections
查看 `pizza` 資料庫的 `reservations`，應該會看到那筆資料。

## 三、放到網路上（任一個都可以）
Render、Railway、Fly.io 這類平台都支援 Node.js。以 Render 為例：
1. 把整個資料夾上傳到 GitHub（`.env` 已被 .gitignore 排除，不會上傳）。
2. Render → New → Web Service → 選這個儲存庫。
3. Build Command：`npm install`　Start Command：`npm start`
4. Environment 新增 `MONGODB_URI`（貼你的連線字串）。
5. 部署完成後得到的網址就是網站網址。

## 資料格式（reservations）
每筆訂位一個文件：`code`（6 碼代號）、`date`、`time`、`slot`、`kind`、`party`、`seating`、
`childSeats`、`utensils`、`birthday`、`notes`、`name`、`phone`、`status`（confirmed／cancelled）、`createdAt`。

## 內建的保護
- 伺服器端會再檢查一次：週一公休、過去的日期、時段、手機格式、人數 1–20。
- 同一個訂位代號重送不會重複新增（`code` 有唯一索引）。
- 同一個 IP 每分鐘最多 30 次請求；單次請求上限 20 KB。
- 沒有讀取訂位的 API，客人看不到別人的資料。查看請用 Atlas 或 MongoDB Compass。

## 注意
- 沒有自動發簡訊或 Email，確認訂位請用手機號碼聯絡客人。
- 沒有名額上限檢查。
- 客人頁面的「我的訂位」只存在他自己的瀏覽器；取消需要代號和手機號碼相符。
- 手機號碼是個資，請設定好 Atlas 帳號權限，不要把連線字串公開。

## 首頁窯溫切換器

`index.html` 的招牌區（`#signature`）輪播下方有「窯溫火候」卡片：滑桿與三顆快捷鈕（300°C 溫火、400°C 柴燒、485°C 猛火），預設 400°C。

- 切換時會同步更新溫度、預估出爐秒數（180 → 90 → 60 秒）、火力條與說明文字。
- 有 GSAP 時，溫度與秒數會跳動補間，並把 `contrast`、`saturate`、`brightness` 與暖橘光暈（`--glow`）寫到 `#pizzaCarousel` 的 CSS 變數；沒有 GSAP 或使用者開啟「減少動態」時直接切換。
- 要改三段火候的數值與文案，編輯 `home-motion.js` 裡 `initTemp()` 的 `LEVELS`；要改外觀，編輯 `home-motion.css` 最後面「窯溫互動切換器」那一段。
- 卡片預設隱藏，由 JavaScript 啟用，所以關掉 JavaScript 時不會出現無法操作的控制項。
