# 福音車原始碼

這個 `source` 分支是公開前端與 Cloudflare Worker 的程式來源。GitHub Pages 從同一儲存庫的 `gh-pages` 分支發布靜態成品。

[正式網站](https://edisonliu-code.github.io/clc-caleb-website/?view=rides) · [開發手冊](DEVELOPMENT.md) · [AI 接手指引](AGENTS.md)

## 開發

```sh
npm ci
npm run build
npm test
npm run dev -- --port 3000
```

以 Node.js 24 以上版本執行。開啟 `http://127.0.0.1:3000` 測試 SQLite 與範例管理員。公用及後台 UI 都修改 `public/app.js` 和 `public/styles.css`。由 `npm run build:pages` 產生可部署到 `gh-pages` 的版本。建置 Pages 時，設定 `CALEB_API_ORIGIN` 和 `CALEB_ADMIN_ORIGIN` 為該環境的 Worker 來源。

## Cloudflare

以 `wrangler.toml.example` 及 `deploy/wrangler.google-staff.toml.example` 建立本機部署設定，再填入有權限的目標環境及 D1 綁定。正式的 Google 用戶端設定、工作階段密鑰、司機驗證密鑰及 LINE 推播金鑰（`LINE_CHANNEL_ACCESS_TOKEN`、`LINE_CHANNEL_SECRET`、`LINE_GROUP_ID`）透過 Cloudflare 管理。

正式內部安全指引由維護者提供 `private-assets/safety-guide.json` 及 `private-assets/safety-guide-2025-09-03.pdf`。本機測試預設使用公開指引。正式 Worker 建置使用 `CALEB_REQUIRE_PRIVATE_ASSETS=1 npm run build`，以確保文件齊備。Cloudflare 正式 D1 現有帳號與資料沿用部署環境。
