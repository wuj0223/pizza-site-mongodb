# 披薩工坊網站（MongoDB 版）

網站、菜單 API、內用訂位 API、外帶取餐 API 在同一個 Node.js（**Express**）伺服器上。資料存進 MongoDB 的三個集合：
菜單 `pizza.menu_items`、內用訂位 `pizza.reservations`、外帶取餐 `pizza.takeout_orders`（訂位與外帶**互相獨立**）。
菜單頁用 **Vue 3** 從 `/api/menu` 讀資料庫的菜單。
瀏覽器不能直接連 MongoDB，所以中間要有這個伺服器；任何人用網址進來都能訂位或下外帶單。

## 資料夾
- `server.js` Express 伺服器（提供網站、掛載三組 API、啟動時建立索引與預設菜單）
- `data/menu-seed.json` 預設菜單（七款）。`menu_items` 是空的時候，伺服器啟動會自動用它建立；之後以資料庫為準
- `models/Reservation.js` 內用訂位：集合名稱、欄位白名單與驗證、索引
- `models/TakeoutOrder.js` 外帶取餐：集合名稱、驗證、取餐碼產生、3D 配方快照與價格計算、索引
- `models/MenuItem.js` 菜單：集合 `menu_items`、讀取上架中的菜單、預設菜單
- `routes/menu.js` `GET /api/menu`
- `routes/reservations.js` `/api/reservations` 路由（內用訂位）
- `routes/takeout.js` `/api/takeout-orders` 路由（一張單可以有多個品項、各自數量）
- `lib/util.js` 共用小工具（時區、日期、限流、非同步錯誤處理）
- `public/` 網站檔案（所有檔名都是小寫，部署到 Linux 主機不會出問題），結構如下：

```
public/
├─ index.html / menu.html / reserve.html / builder.html    四個頁面（只有版面）
│    reserve.html 是「線上訂餐」：標題旁切換「內用訂位／外帶取餐」兩個面板
├─ config.js       訂位 API 位置（window.PIZZA_CONFIG.endpoint）
├─ catalog.json    餅皮／配料的名稱與價格（伺服器送出時，會把裡面的 menu 換成資料庫 menu_items 的經典口味）
├─ css/            所有樣式
│   ├─ styles.css        全站共用：色彩變數、導覽列、按鈕、頁尾、選項鈕
│   ├─ form.css          訂餐頁兩個面板共用的表單樣式（欄位、加減鈕、摘要、憑證卡、列印）
│   ├─ reserve.css       訂餐頁頁首切換鈕 + 內用訂位面板
│   ├─ takeout.css       外帶面板（購物車、數量、多筆客製）
│   ├─ builder.css       3D 工坊
│   ├─ home.css          首頁：主視覺、招牌區、Bootstrap 輪播
│   ├─ home-motion.css   首頁開場：雙門
│   └─ menu.css          菜單頁
├─ js/             所有程式
│   ├─ builder.js        3D 工坊（Three.js）
│   ├─ reserve.js        內用訂位面板
│   ├─ takeout.js        外帶面板
│   ├─ mode.js           內用／外帶切換（淡入淡出、鍵盤左右鍵、網址 hash）
│   ├─ cart-store.js     外帶購物車的存取（3D 橋接腳本與外帶面板共用，內用面板不碰）
│   ├─ takeout-bridge.js 3D 工坊 → 外帶購物車的橋接（由伺服器附加到 builder.html，見下）
│   ├─ home-motion.js    首頁開場：雙門滾動拉開（GSAP + ScrollTrigger）
│   └─ menu.js           菜單頁（Vue 3：讀 /api/menu、分類篩選）
└─ img/            圖片，包含開場用的烤箱門圖 oven-door-left.png / oven-door-right.png（可直接換成你自己的圖，檔名不變）
```

改配料或餅皮價格：改 `builder.js` 最上面的 `CRUSTS`、`MEATS`、`VEG`，**同時**改 `catalog.json` 的同一筆（外帶訂單的價格由伺服器依 `catalog.json` 計算）。
改**經典口味**（七款披薩）的名稱、價格、說明或下架：直接改資料庫的 `menu_items`（見下面「菜單與 Vue」），菜單頁與外帶計價會一起更新，不用改程式。
改經典配方：改 `builder.js` 的 `PRESETS`（面板上顯示哪四顆由 `QUICK` 決定）。
改顏色：改 `styles.css` 最上面的色彩變數。

### 網站功能小抄
- 3D 工坊：`builder.html?preset=hawaiian` 會直接套用配方（菜單頁的「在 3D 工坊試配」就是用這個）。右下角按鈕是「帶入外帶訂單」（原本的「帶入訂位備註」已由橋接腳本改掉），配方只會交給外帶面板。
- 訂位頁：進頁面會先呼叫 `GET /api/health`，超過 3.5 秒沒回應就顯示「伺服器正在喚醒中」。送出超過 4 秒按鈕會改成「正在喚醒伺服器並送出…」。送出失敗後重送，只要內容沒變就沿用同一個訂位代號，伺服器會當成同一筆，不會重複訂位。
- 訂位成功畫面有「複製訂位代號」和「列印／存成 PDF」，列印時只會印出憑證卡。
- 「查詢／取消訂位」輸入代號 + 手機即可，不必是當初訂位的那台裝置。

### 外帶取餐與 3D 工坊（只連動外帶面板，不連動內用訂位）
- 入口：導覽列的「線上訂餐」→ 標題旁切換「內用訂位／外帶取餐」。導覽列沒有單獨的「外帶取餐」連結；舊網址 `takeout.html` 由伺服器導到 `reserve.html#takeout`。
- 外帶是購物車：經典口味每款有 −／＋ 數量（單項最多 20、整張單最多 30）；3D 客製可以帶入很多筆，每筆各自的數量與備註（備註最多 100 字），另有整單備註（240 字）。
- 流程：外帶面板「前往 3D 工坊客製」→ `builder.html?from=takeout` → 配好後按「帶入外帶訂單」→ 回到 `reserve.html#takeout`，這一筆出現在客製清單。想再配一個就按「＋ 再去 3D 工坊配一個」，可以連續帶入；配方完全相同的會合併成同一筆（數量 +1）。每筆有「調整配方」（`builder.html?from=takeout&edit=<那一筆的 id>`，改完會更新同一筆、保留數量與備註）和「移除」。「清除 3D 配方」會一次清掉全部客製。
- 購物車存在瀏覽器 `localStorage['pizza-takeout-cart']`（只存代號、數量、備註），重新整理或去工坊再回來都還在，送出成功後清空。舊版單一配方 `pizza-takeout-recipe` 會自動升級成一筆。
- 怎麼做到不動 3D 工坊的畫面與程式（`builder.html` 只改了三個檔案路徑，`builder.css`／`builder.js` 內容沒變）：`server.js` 送出 `builder.html` 時，在 `</body>` 前多附 `cart-store.js` 與 `takeout-bridge.js` 兩行（磁碟上的檔案沒有變）。橋接腳本讀工坊畫面上已選的餅皮與配料，加進購物車，再跳到外帶面板。
- 內用訂位面板完全沒有 3D 或購物車資料：`reserve.js` 不讀任何配方或備註，`/api/reservations` 只收白名單欄位。
- 如果你之後願意直接改 `builder.html`，把那兩行 `<script>` 加進去，並拿掉 `server.js` 裡的 `serveBuilder`，效果相同。
- 外帶價格：前端只傳代號與數量，名稱、單價、小計、預估總價都由伺服器查 `catalog.json` 重算，改封包也改不了價格。

### 首頁開場動畫
- 一進首頁會看到兩扇烤箱門，向下滾動就會往兩側拉開，露出主頁；往回捲到最上面，門會再關起來。右下角「略過開場」可直接跳過。
- 想換門的圖片：用同樣檔名覆蓋 `img/oven-door-left.png`、`img/oven-door-right.png`。建議各 1000×1500 左右，把手或接縫畫在靠中線的那一側，圖片會以 `object-fit: cover` 填滿各 50% 的畫面。
- 想調整速度：捲動距離是 `home-motion.css` 裡 `#oven-scroll-spacer` 的高度（預設 100vh，調大會拉長開門過程），平滑程度是 `home-motion.js` 的 `scrub: 1`。
- 保險機制：GSAP 載入失敗、載入超過 6 秒，或使用者開啟「減少動態」時，整個開場會自動關閉，網站照常使用，門不會擋住畫面。
- 只有 `index.html` 使用這些檔案，3D 工坊不受影響。

### API 一覽
| 路由 | 說明 |
|---|---|
| `GET /api/health` | 回傳 `{ ok: true, status: "awake" }`，不查資料庫 |
| `GET /api/menu` | 菜單：`{ ok, source: "db" \| "fallback", items: [...] }`。資料庫讀不到時回傳預設七款（`source` 是 `fallback`），菜單頁不會壞 |
| `GET /catalog.json` | 餅皮與配料取自檔案，`menu`（經典口味）取自資料庫；外帶面板與 3D 工坊橋接都讀這一份 |
| `POST /api/reservations` | 新增內用訂位（只收白名單欄位，`builderConfig`、`customPizzaNote` 等多餘欄位會被忽略、不寫入） |
| `POST /api/reservations/lookup` | 用 `code` + `phone` 查詢，回傳訂位內容（不含手機號碼） |
| `POST /api/reservations/cancel` | 用 `code` + `phone` 取消 |
| `POST /api/takeout-orders` | 新增外帶訂單，回傳 `{ ok, code, order }`；取餐碼 `TK-XXXX` 由伺服器產生 |
| `GET /api/takeout-orders?code=TK-XXXX&phone=09xxxxxxxx` | 取餐碼 **加** 電話都對才回傳該筆訂單。不開放只用電話或列出全部，避免個資外洩；要看全部請用 Compass／mongosh |

### 菜單與 Vue（資料庫 → 網頁）
- 菜單存在 `pizza.menu_items`。第一次啟動、集合是空的時候，伺服器會用 `data/menu-seed.json` 自動建立七款；之後伺服器**不會**再蓋掉你的修改。
- 欄位：`id`（唯一代號，3D 工坊試配與外帶都用它）、`order`（排序）、`name`、`nameEn`、`price`、`cats`（分類陣列：`classic`、`meat`、`veg`）、`badge`（徽章文字，可留空字串）、`desc`（說明）、`available`（`false` 就下架）。
- 在 Atlas 的 Browse Collections 或 Compass 直接改文件即可。伺服器把菜單快取 30 秒，所以最慢 30 秒後，菜單頁和外帶頁的名稱與價格就會跟著變；外帶訂單的計價也是讀同一份，不會出現「菜單 300、結帳 290」。
- 想把菜單重設成預設：刪掉 `menu_items` 整個集合（或清空），重新啟動伺服器就會再建立一次。
- `menu.html` 用 Vue 3（從 jsDelivr CDN 載入 `vue@3.4.21`），`js/menu.js` 裡的 Vue 應用程式呼叫 `GET /api/menu`，用 `v-for` 畫出卡片、用 `computed` 依分類篩選。API 失敗會顯示「重新載入」；Vue 本身載入失敗會改顯示說明文字，頁面下方的完整菜單圖片仍然可看。
- 新增一款披薩：在 `menu_items` 加一筆，欄位同上。若想在 3D 工坊「試配」，還要在 `builder.js` 的 `PRESETS` 加同一個 `id` 的配方，不然那顆按鈕會打開沒有預設配方的工坊。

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
查看 `pizza` 資料庫的 `reservations`，應該會看到那筆資料。再到「外帶取餐」下一筆，會看到新的 `takeout_orders` 集合（第一次寫入時自動建立，索引在伺服器啟動時建立）。

## 三、放到網路上（任一個都可以）
Render、Railway、Fly.io 這類平台都支援 Node.js。以 Render 為例：
1. 把整個資料夾上傳到 GitHub（`.env` 已被 .gitignore 排除，不會上傳）。
2. Render → New → Web Service → 選這個儲存庫。
3. Build Command：`npm install`　Start Command：`npm start`
4. Environment 新增 `MONGODB_URI`（貼你的連線字串）。
5. 部署完成後得到的網址就是網站網址。

## 資料格式
### takeout_orders（外帶取餐）
每筆外帶訂單一個文件：`code`（`TK-XXXX`，唯一索引）、`pickupDate`、`pickupTime`、`customerName`、`customerPhone`、
`items`（品項陣列，見下）、`pizzaItem`（一行摘要，例如「經典瑪格麗特 ×2、客製化披薩 #1 ×1」）、`totalQty`（披薩總數）、
`customPizzaNote`（整單備註，最多 240 字）、`estTotal`（預估金額）、`status`（預設 `pending`）、`createdAt`、`requestId`（防止網路重送時重複下單）。

`items` 的每一項：`pizzaId`（菜單代號或 `custom`）、`pizzaItem`（名稱；客製是「客製化披薩 #1」…）、`qty`、`unitPrice`、`lineTotal`、
`builderConfig`（客製才有，經典為 `null`）、`note`（客製這一筆的備註，最多 100 字）。

`builderConfig` 的內容：`source`、`crust`（`id`、`name`、`price`）、`toppings`（陣列，每項 `id`、`name`、`price`）、`toppingsTotal`、`estPrice`、`summary`。

限制：每項最多 20 個、整張單最多 30 個、客製最多 10 筆不同配方。同一款經典口味重複出現會合併。上一版（單一披薩）留下的舊訂單仍可查詢，伺服器會自動補成只有一項的 `items`。

取餐時間規則（`models/TakeoutOrder.js` 最上面可改）：今天起 14 天內、週一公休、時間格同內用訂位（11:30–14:00、17:30–21:00，每 30 分鐘）、當天要提前 30 分鐘。

### reservations（內用訂位）
每筆訂位一個文件：`code`（6 碼代號）、`date`、`time`、`slot`、`kind`、`party`、`seating`、
`childSeats`、`utensils`、`birthday`、`notes`、`name`、`phone`、`status`（confirmed／cancelled）、`createdAt`。

## 內建的保護
- 伺服器端會再檢查一次：週一公休、過去的日期、時段、手機格式、人數 1–20（外帶：日期範圍、時間格、餅皮與配料代號、備註長度）。
- 同一個訂位代號重送不會重複新增（`code` 有唯一索引）。
- 同一個 IP 每分鐘最多 30 次請求（訂位與外帶共用）；單次請求上限 20 KB。
- 沒有「列出全部」的 API，客人看不到別人的資料；外帶查詢一定要取餐碼和電話都對。查看請用 Atlas 或 MongoDB Compass。

## 注意
- 沒有自動發簡訊或 Email，確認訂位請用手機號碼聯絡客人。
- 沒有名額上限檢查。
- 客人頁面的「我的訂位」只存在他自己的瀏覽器；取消需要代號和手機號碼相符。
- 手機號碼是個資，請設定好 Atlas 帳號權限，不要把連線字串公開。

## 驗證兩張集合分開寫入（MongoDB Compass 或 mongosh）
先在網站上各送一筆：「線上訂位」一筆、「外帶取餐」一筆（外帶可先用 3D 工坊配一份帶入）。

    mongosh "<你的連線字串>"
    use pizza
    show collections                       // 應該同時有 reservations 與 takeout_orders

    db.reservations.countDocuments()
    db.takeout_orders.countDocuments()

    // 內用訂位：不應該有任何 3D／外帶欄位（要是 0）
    db.reservations.countDocuments({ $or: [ { builderConfig: { $exists: true } }, { customPizzaNote: { $exists: true } }, { pizzaItem: { $exists: true } } ] })
    // 外帶訂單：不應該有任何內用欄位（要是 0）
    db.takeout_orders.countDocuments({ $or: [ { party: { $exists: true } }, { seating: { $exists: true } } ] })

    // 看最新幾筆
    db.reservations.find({}, { _id: 0, code: 1, date: 1, time: 1, party: 1, name: 1, status: 1 }).sort({ createdAt: -1 }).limit(3)
    db.takeout_orders.find({}, { _id: 0, code: 1, pickupDate: 1, pickupTime: 1, pizzaItem: 1, totalQty: 1, customPizzaNote: 1, estTotal: 1, status: 1 }).sort({ createdAt: -1 }).limit(3)

    // 只看有帶 3D 配方的外帶單
    db.takeout_orders.find({ "items.builderConfig": { $ne: null } }, { _id: 0, code: 1, "items.pizzaItem": 1, "items.qty": 1, "items.builderConfig.summary": 1 })

    // 索引（takeout_orders 應有 code 唯一、requestId 唯一（partial）、取餐日期時間、電話）
    db.takeout_orders.getIndexes()
    db.reservations.getIndexes()

在 Compass 裡：左側選 `pizza`，會看到兩個集合；在 `reservations` 的 Filter 輸入 `{ builderConfig: { $exists: true } }` 應該查不到任何文件。

## 外帶取餐的注意事項
- 資料庫連線與環境變數都沒有變（`MONGODB_URI`、`DB_NAME`）。部署新版後，`takeout_orders` 會在第一筆外帶單寫入時自動出現。
- 伺服器現在用 **Express 4**，`package.json` 多了 `express` 這個套件。第一次更新到新版後，本機要再執行一次 `npm install`；Render 的 Build Command 本來就是 `npm install`，重新部署時會自動裝好。
- 資料庫仍是 MongoDB 官方驅動程式，沒有使用 Mongoose。`models/` 裡的檔案扮演 Mongoose Model 的角色：集合名稱、欄位驗證、索引。
- 速率限制依使用者 IP 計算（`app.set('trust proxy', 1)`，Render 前面有一層代理）。舊版在 Render 上看到的是代理的 IP，等於所有人共用同一個額度。
- 餅皮與配料的價格要和 `builder.js` 一致，不一致時外帶單以 `catalog.json` 為準；經典口味的價格以資料庫 `menu_items` 為準。

## 門市位置地圖（Leaflet）
首頁頁尾有「門市位置」地圖，用 Leaflet 1.9.4（cdnjs）加 OpenStreetMap 圖磚，標記是 CSS 畫的圖釘，不需要額外圖片。

- **座標在 `public/config.js` 的 `window.STORE`**（`lat`、`lng`、`zoom`）。目前是示意座標（台北市信義區），請改成真實店址。查法：在 Google 地圖對店址按右鍵，第一行數字就是「緯度, 經度」。
- 頁尾的文字地址（`index.html`）是另外寫的，改店址時兩邊都要改。
- 「開啟導航」會開 Google 地圖，帶入同一組座標。
- 地圖捲到頁尾附近才載入；載入失敗時會顯示「在 OpenStreetMap 開啟」的連結，不會影響網站其他部分。
- 網頁捲動時滾輪不會被地圖攔走，點一下地圖後才能用滾輪縮放；手機上單指拖曳留給頁面捲動，可用 ＋／－ 縮放。
- 檔案：`public/js/map.js`、`public/css/map.css`。地圖圖磚用 OpenStreetMap 公用伺服器，適合課程作業與小流量；正式營運請改用自己的圖磚服務。

## 更新到 GitHub 時要刪掉的舊檔
網頁上傳只會新增與覆蓋，不會刪檔。如果你的 repo 之前傳過舊版，下面這些要手動刪掉，不然同一個檔案會同時放在兩個地方：
- `public/` 根目錄裡所有 `.css` 和 `.js`：`styles.css`、`builder.css`、`form.css`、`home.css`、`home-motion.css`、`menu.css`、`reserve.css`、`takeout.css`、`builder.js`、`cart-store.js`、`home-motion.js`、`menu.js`、`mode.js`、`reserve.js`、`takeout.js`、`takeout-bridge.js`（現在都在 `css/` 或 `js/` 裡；`config.js` 例外，仍在根目錄）。
- `public/oven-door-left.png`、`public/oven-door-right.png`（已搬到 `img/`）。
- `public/takeout.html`（外帶已併入 `reserve.html` 的切換面板；伺服器會把 `/takeout.html` 導向 `reserve.html#takeout`）。
- 任何不在上面「資料夾」清單裡的舊檔。

`public/` 根目錄最後應該只剩：4 個 HTML、`config.js`、`catalog.json`，以及 `css/`、`js/`、`img/` 三個資料夾。

專案最外層這次新增了 `data/`（預設菜單）、`models/MenuItem.js`、`routes/menu.js`、`routes/reservations.js`，上傳時要一起傳。

`builder.html` 這次改了三行：`href="css/styles.css"`、`href="css/builder.css"`、`src="js/builder.js"`；`builder.css` 與 `builder.js` 只搬位置，內容沒有動。
