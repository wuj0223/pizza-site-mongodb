# 披薩工坊網站（MongoDB 版）

網站和訂位 API 在同一個 Node.js 伺服器上，訂位資料存進 MongoDB 的 `pizza.reservations` 集合。
瀏覽器不能直接連 MongoDB，所以中間要有這個伺服器；任何人用網址進來都能訂位。

## 資料夾
- `server.js` 伺服器（提供網站與訂位 API）
- `public/` 網站檔案，結構如下：

```
public/
├─ index.html      首頁
├─ menu.html       菜單頁
├─ builder.html    3D 披薩工坊頁（只有版面，程式在 js/builder.js）
├─ reserve.html    線上訂位頁（程式在 js/reserve.js）
├─ config.js       訂位 API 位置
├─ css/
│  ├─ base.css     共用：色彩變數、導覽列、按鈕、頁尾、選項鈕
│  ├─ home.css     首頁：主視覺、招牌區、Bootstrap 輪播
│  ├─ menu.css     菜單頁
│  ├─ builder.css  3D 工坊：烤爐背景、舞台、配料選單
│  └─ reserve.css  訂位頁
├─ js/
│  ├─ builder.js   3D 披薩（Three.js）：餅皮、配料模型與動畫、價格試算
│  └─ reserve.js   訂位表單、月曆、送出與取消
└─ img/            圖片
```

改配料或價格：改 `js/builder.js` 最上面的 `CRUSTS`、`MEATS`、`VEG`。
改顏色：改 `css/base.css` 最上面的色彩變數。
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
