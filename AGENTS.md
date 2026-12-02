# AI 接手指引

1. 先讀 [README.md](README.md) 和 [DEVELOPMENT.md](DEVELOPMENT.md)。正式網站是加樂團契福音車，公開儲存庫是 `EdisonLiu-code/clc-caleb-website`，原始碼在 [source](https://github.com/EdisonLiu-code/clc-caleb-website/tree/source)，發布分支是 `gh-pages`。
2. 開發時從 `source` 分支開始，修改 `public/`、`worker/` 或 `scripts/`，使用 `npm run build:pages` 產出靜態網站。開發手冊有逐檔索引與測試指令。
3. SR 提供每週確認版的司機、車輛與休會。福音車後台維護長輩與司機基本資料、Q1–Q4 長輩週名單及已確認的乘客安排。更新 SR 時保留乘客與歷史紀錄。名單和搭乘更新沿用資料 ID 與版本檢查。
4. 保持現有手機操作和站內權限。登入、嵌入或公開 API 變更需同時檢查一般瀏覽器、LINE、SR 入口，以及未登入／已登入的回應。測試使用合成資料。
5. 提交前執行適用的語法檢查與測試。以功能分支或 PR 交付；正式部署及 D1 改動按使用者授權執行。使用專案目前的發布目標，並在完成後附提交與驗證結果。
