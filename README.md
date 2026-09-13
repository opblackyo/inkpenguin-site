# InkPenguin · 墨企鵝

水墨風格的個人技術網站。保留原生 HTML 與書法字型，使用 Vite 建置，瀏覽器端不依賴 UI 框架。

## 開發

Node.js 20.19+ 或 22.12+。

```sh
npm ci
npm run dev
```

開啟 http://localhost:5173。

## 建置與驗證

```sh
npm test
npm run build
npm run test:browser
npm run test:transition
npm run test:portfolio
npm run preview
```

瀏覽器檢查預設使用已安裝的 Google Chrome；可用 `TEST_BROWSER_PATH` 指定 Chromium 執行檔。截圖與結果存於 `.artifacts/`（不提交）。

`test:transition` 使用 Chrome 對照 Git 中的已接受原版 `d26265b` 與本機建置，保存首頁／About 雙向切換錄影、截圖與收尾像素差至 `.artifacts/transition-review/`。需要完整 Git 歷史；這項檢查目前固定使用已安裝的 Chrome。動畫結束前後若超過 100 個像素有明顯色差，測試會失敗。

部署時將建置指令設為 `npm run build`，輸出目錄設為 `dist`。產物是靜態 HTML、CSS、JS、圖片與字型，可用於 Cloudflare Pages、GitHub Pages 或其他靜態空間。作品頁由建置產生，正式站不能只提供原始碼目錄；本機請用 `npm run dev`，完整產物預覽用 `npm run preview`。模組化腳本不能使用 `file://` 開啟。

## 作品選集

- 首頁保留精選專案與全部作品的入口，不放長篇專案說明。
- `/projects/` 提供主題、公開／私有與關鍵字篩選，篩選狀態保存在 URL。
- `/projects/<id>/` 是個別靜態簡介頁，包含目的、實作、限制、技術、最近推送、來源或私有提示；關閉 JavaScript 仍可閱讀與跳轉。
- `src/projects-data.js` 是人工編輯後可公開的摘要；新增作品請填唯一 id、分類、狀態、日期、邊界與公開來源。私有專案的 `repos` 必須留空，不放私人 README、憑證、內部路徑或研究參數。
- `site/portfolio.js` 在開發時提供相同路由，在建置後輸出作品目錄與各專案的 HTML，重用首頁的樣式、字型與互動腳本。
- `src/catalog.js` 與 `src/projects.css` 負責目錄篩選與作品頁版面。
- 本機 `.artifacts/private-repository-review.md` 是不提交、不部署的私人盤點報告，不可複製進公開作品資料。
- 現有部署平台的 build/output 設定尚未在本次工作修改；上線前必須確認使用 `npm run build`／`dist`。

## 動畫與結構

- `src/ink-field.js`：共用的程序化墨緣、濃淡水痕與擴散曲線。
- `src/theme.js`：背景 Canvas、文字接觸時機、畫框局部染色、切換中斷與清理。
- `src/interactions.js`：落筆墨跡、靜止後休眠的游標、卡片、選單與進場效果。
- `style.css`：書法字體、宣紙紋理、深淺主題、手機排版與減少動態效果設定。

深淺切換均從畫面中央擴散，時間為 960 毫秒，先快後慢。墨水沿著固定的程序化紙面吸收紋理前進，不是縮放一張墨斑。背景 shader 產生濃墨、半透明濕邊及紙面顆粒；背景與畫框共用吸收場，畫框以局部柔邊遮罩染色。只複製非互動的頭像畫框，頁面內容持續可操作。

WebGL context、shader 與 128 × 128 紋理預熱一次並重用；背景解析度上限為 100 萬像素，只在切換時要求動畫幀。文字接觸距離只在尺寸或捲動位置改變時重算。竹子採逐像素差異混色，在同一畫面的深淺兩側都保有對比，不會等整株切換混色模式。系統要求減少動態效果、WebGL 不可用或 context 遺失時，安全地直接切換主題。

無頭瀏覽器的動畫計時只能作回歸檢查，不能代表實際螢幕幀率或宣稱比原版更流暢；視覺效果仍需在目標裝置預覽比較。

字型來源與授權見 `assets/fonts/FONT-SOURCES.md`，也會隨建置輸出。
