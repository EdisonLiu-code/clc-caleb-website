# 福音車開發手冊

架構以 2026-12-02 上線的 SR 與後台編輯版本為準。使用者操作見 [README](README.md)，接手順序見 [AGENTS.md](AGENTS.md)。

## 架構

```mermaid
flowchart LR
  Guest["訪客瀏覽器"] --> Pages["GitHub Pages｜公開前端"]
  Pages --> PublicAPI["Cloudflare｜公開 API"]
  Pages --> Staff["Cloudflare｜Google 登入與管理後台"]
  Google["Google Identity Services"] --> Staff
  Staff --> DB["Cloudflare D1｜福音車資料"]
  PublicAPI --> DB
  SR["SR 服事表｜Firebase Firestore"] --> Staff
```

| 元件 | 正式入口 | 職責 |
| --- | --- | --- |
| GitHub Pages | [福音車網站](https://edisonliu-code.github.io/clc-caleb-website/?view=rides) | 以 HTML、CSS 和原生 JavaScript 提供訪客與管理者畫面，使用 `?view=rides` 等查詢參數表示頁面。 |
| `clc-caleb-public-api` | [公開 API](https://clc-caleb-public-api.piggingg.workers.dev/api/public-workspace) | 限定可用 API 路由與 CORS 來源，提供公開摘要、安全指引、申請及司機手機解鎖。 |
| `clc-caleb-google-staff` | 由福音車入口的「管理者登入」叫用 | 驗證 Google 身分，執行網站角色檢查，提供管理頁、名單與內部 API。使用者停留在 GitHub Pages。後台導覽使用同一網站的 `view` 參數。 |
| D1 `clc-caleb` | Cloudflare 後端綁定 `DB` | 保存長輩、司機、每週搭乘、帳號、申請與登入交換紀錄。 |
| SR 服事表 | [SR 入口](https://clc-sr-portal.pages.dev/sr-serve/) | SR 維護定稿班表。福音車 Worker 讀取季度主檔與接送欄資料，寫入福音車自己的排班資料。 |

## 從哪裡修改

### `gh-pages` 發布分支

| 路徑 | 用途 |
| --- | --- |
| `index.html` | 靜態入口、Worker 來源以及帶版本的 JS／CSS 引用。 |
| `app.js` | 公開頁渲染、訪客解鎖、接送和導航畫面、LINE 登入分流及 SR 嵌入彈窗回傳。 |
| `styles.css` | 版面、行動版斷點、接送卡片與狀態樣式。 |
| `.nojekyll` | 讓 GitHub Pages 直接發布靜態檔。 |
| `README.md`、`DEVELOPMENT.md`、`AGENTS.md` | 網站說明、開發手冊及 AI 接手指引。 |

### `source` 開發分支

以下路徑位於同一儲存庫的 [source 分支](https://github.com/EdisonLiu-code/clc-caleb-website/tree/source)。

| 路徑 | 用途 |
| --- | --- |
| `public/app.js`、`public/styles.css`、`public/index.html` | Worker 服務的 UI 原始碼。後台 Excel 式表格、四個季度頁籤及 SR 預覽都從這裡修改。 |
| `public/google-login.js`、`worker/google-staff.js` | Google 登入頁、憑證驗證、工作階段及嵌入頁的登入交換。 |
| `worker/index.js` | 主 API 路由、D1 載入與儲存、欄位驗證、角色及公開資料篩選。 |
| `worker/dispatch-editor.js` | 管理員編輯長輩、司機和每週搭乘資料，以及預覽和套用 SR 班表。 |
| `worker/sr-schedule.js` | SR Firestore 讀取、季度與日期驗證、司機／車輛對應及休會處理。 |
| `worker/standalone.js`、`worker/embed-headers.js` | 公開路由、CORS 及嵌入來源限制。 |
| `scripts/build.mjs`、`scripts/build-pages.mjs` | 建置 Worker 成品與 Pages 靜態檔。以來源檔修改，建置時再產生 `dist/`。 |
| `wrangler.toml`、`deploy/wrangler.google-staff.toml` | 分別對應公開 API Worker 和 Google 登入 Worker 的部署設定。 |
| `drizzle/`、`scripts/sqlite.mjs`、`test/` | D1 遷移、本機 SQLite 和測試。 |

公開前端和後台共用 `source/public/` 的 UI。從 `source` 建置 Pages 和 Worker；`gh-pages` 保留靜態發布成品。

## 資料流程與 API

- D1 的 `transport_state` 保存一份含 `people`、`drivers`、`weeks` 的快照。搭乘紀錄用長輩 ID，趟次用司機 ID；改姓名、地址或電話時沿用原 ID。固定上車資料放名冊，臨時上車資料放週紀錄。
- 管理員透過 `PUT /api/dispatch-roster` 儲存單一名單的列變更和指定週的搭乘變更。用回傳的 `revision` 辨識版本，遇到 409 就重新載入並處理衝突。網站還有 `PUT /api/rides` 處理既有搭乘編輯入口，`PUT /api/actual` 記錄去回程實際搭乘人數。
- SR 季度主檔位於 `clc_sr_roster_quarters/{季度}`，接送欄位在 `parts/shuttle`，按週 ID 讀取司機與車輛。以台北日期和季度對應 D1 的週紀錄。教會車同一位司機可以對應多趟，自用車按 SR 車輛編號對應。
- `POST /api/sr-dispatch` 使用 `preview` 和 `apply` 兩步。預覽回傳班表摘要、需核對的司機與版本資訊；套用會再讀 SR 並比對當前 D1 版本與預覽摘要。初稿、欄位錯誤、重複車輛或無法核對的司機都會阻擋套用。
- 公開入口使用 `GET /api/public-workspace`。手機解鎖使用 `POST /api/team-state`；公開摘要和解鎖結果是不同回應。聯絡資料依現有角色／本週解鎖規則由後端篩選。
- 工作人員帳號與角色由 `site_member` 儲存。管理員用 `/api/members` 管理站內權限。Google 驗證完成後仍須符合站內角色；網站角色與 GitHub、Google Cloud 或 Cloudflare 管理權限各自設定。
- 一般開啟和 SR 內嵌都由同一頁開啟 Google 登入彈窗。登入後回傳一次性結果給原頁，交由 Worker 兌換 HttpOnly 分區工作階段 Cookie。原頁以授權的跨來源 API 呼叫顯示管理畫面。LINE 內建瀏覽器以「在手機瀏覽器開啟」流程處理 Google 登入。更改登入或安全標頭時，同時檢查一般瀏覽器、LINE 和 SR 嵌入。

## 本機開發

**只改公開前端**時，在此儲存庫可先檢查語法和靜態變更。

```sh
git clone --branch source https://github.com/EdisonLiu-code/clc-caleb-website.git
cd clc-caleb-website
git switch -c feature/your-change
node --check public/app.js
git diff --check
```

從一般本機 origin 開靜態預覽時，正式 API 會依 CORS 規則拒絕部分請求。請保持正式 CORS 設定，以完整原始碼的本機服務或使用合成資料的測試環境驗證互動。

**改完整後台**時，在已授權的來源工作區使用 Node.js 24 以上版本。

```sh
npm ci
npm run build
npm test
npm run dev -- --port 3000
```

本機服務在 `http://127.0.0.1:3000`，使用 SQLite 和測試管理者身分。可檢查 `/roster`、`/drivers`、`/manage` 與 `/rides`。正式 Google 和 SR 嵌入流程需用已授權的測試環境或對應測試案例驗證。使用測試資料演練季度切換、切換前儲存、直接貼上、單週覆寫、權限不足與資料衝突。

## 發布與驗證

1. **Pages**。檢查根目錄 JS、CSS 和 HTML；更新修改過的 JS／CSS 查詢版本。透過分支和 PR 審查後合併至 `gh-pages`。確認 Pages 的新版本已上線，測試公開網站和管理者入口。
2. **Workers**。先從 `source` 執行 `npm run build`、`npm test`，並依來源分支的 SOURCE.md 準備正式部署設定與內部訓練檔。擁有對應 Cloudflare 權限時，可用目前正式設定執行兩個檢查。

   ```sh
   npx --yes wrangler@4.166.0 deploy --dry-run --config wrangler.toml
   npx --yes wrangler@4.166.0 deploy --dry-run --config deploy/wrangler.google-staff.toml
   ```

   確認 Worker 名稱、環境及 D1 綁定後，獲准發布時才移除 `--dry-run`。正式後台對應 `clc-caleb-google-staff`。舊私人儲存庫的歷史自動化不是現行發布入口。

3. **D1**。資料格式改動採既有的遷移流程。先驗證本機遷移並保存正式資料備份。部署後抽查既有資料、帳號權限及回應狀態。
4. **正式檢查**。公開摘要應能正常讀取；未登入的後台 API 應要求驗證。管理員需能切換季度、編輯兩張名單和管理一週搭乘。SR 初稿應被擋下，確認版預覽應可讀取，套用時確認乘客與歷史資料仍完整。

Google 設定、Cloudflare 權杖、Cookie、D1 備份、名單及真實聯絡資料留在受控環境。GitHub 文件或測試案例使用範例值；需要正式存取時由管理人員在相應服務授權。
