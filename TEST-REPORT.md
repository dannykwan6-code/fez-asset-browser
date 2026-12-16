# MUSE-06 — FEZ Asset Browser 測試報告

日期：2026-12-16。環境：VM headless Chromium（Playwright chromium-1254，swiftshader 軟件渲染）+ Node Vitest。
**未喺用戶 Windows 真機驗證**（FPS/手感未量）。

## A. 通用瀏覽器功能（已完成，附證據）

### 自動化測試（Vitest）
- **41/41 通過**（2 files）：`tests/catalog.test.ts` 25 + `tests/dds-sha-adapters.test.ts` 16。
- 覆蓋：種子候選 CANDIDATE + 雙 SHA 皆 null；SAMPLE 標示；搜尋/多詞/分類/身份/收藏/已有檔案篩選；
  收藏/標籤（trim/去重/空）；身份預設 UNKNOWN；
  **配對：名稱相似自動建議 = CANDIDATE（陰性對照：唔係 VERIFIED）、用戶 VERIFIED 來回 JSON 保留、manifest 配對預設 CANDIDATE**；
  **版本：同名不同內容 → v2 雙 hash 保留、相同內容去重、選舊版還原 hash/大小**；
  匯出→匯入保留 UNKNOWN/CANDIDATE、來源、原始/轉換雙 SHA、provenance、收藏、標籤、版本；
  merge 唔重複唔丟本地版本；manifest 有效/無效（結構錯誤拒絕、欄位錯誤報告+安全預設、hash 63/64/65 邊界兩邊）；
  CSV 雙 SHA + pairingStatus 欄 + 引號 escape；DDS DXT1/3/5 header、1×1 與非 4 倍數邊界、壞 magic/size 拒絕、
  未知 FourCC 唔猜；DXT 解碼（實色、透明、DXT3 alpha、DXT5 alpha、截斷拒絕）；SHA-256 已知向量；
  adapter 分類 + 原始容器拒絕。

### Production build
- `npm run build`（`tsc --noEmit && vite build`）成功。`dist/` 約 720K（主 chunk ~679K / gzip ~181K，有 chunk size 警告，工具性質可接受）。

### 瀏覽器驗證（scripts/verify.mjs，production build，port 4178）
- **24/24 通過，零 console/page error**。包括：
  - 種子目錄 9 條載入；inspector 分開標示「原始 SHA-256」/「轉換檔 SHA-256」；候選身份顯示 CANDIDATE。
  - **真 reload 持久化**：UI 撳收藏 + 加標籤 → `page.reload()` → 收藏/標籤仍在。
  - **Autotest（?autotest=1）19 項全過**：匯入生成 GLB（6 parts/692 tris）→ 3D 預覽；轉換 SHA 已記、原始 SHA 仍 UNKNOWN；
    匯入 PNG 256×256；匯入 DDS DXT5 64×32 + 解碼預覽；名稱相似配對 = CANDIDATE；
    附加轉換檔到 `m_gswd08` 身份保持 CANDIDATE、derived-from 記錄、工具 UNKNOWN；
    manifest 原始 SHA + provenance 分開記錄；同名不同內容 → v2 舊版保留；相同內容去重；
    搜尋/篩選；收藏/標籤/配對 VERIFIED/版本 localStorage 重讀保留；
    比較模式雙 3D 視窗；匯出 JSON → 清空 → 重新匯入還原（條數/收藏/標籤/配對/版本/雙 SHA 分離）；
    原始 `.pak` 被拒絕；CSV 欄位齊全。
- 驗證過程捉到並修好 3 個真問題：貼圖後到無觸發配對建議、明確附加被全域去重擋住、favicon 404；
  目視截圖再捉到 `hidden` 被 CSS 蓋過（drop overlay 長駐）、配對貼圖令模型變黑、inspector 欄位重疊，全部修好重驗。

### 截圖（screenshots/）
1. `01-main-candidate-awaiting-file.png` — 主畫面，`all11_m` CANDIDATE 等待檔案
2. `02-sample-weapon-paired-texture.png` — 範例武器 + 配對貼圖 CANDIDATE
3. `03-texture-browser.png` — 貼圖瀏覽（縮圖 + 3D 平面預覽）
4. `04-comparison-mode.png` — 比較模式雙視窗 + 對照表
5. `05-search-candidate-inspector.png` — 搜尋 gswd + 候選 inspector（雙 SHA 分離）
6. `06-autotest-results.png` — autotest 結果面板

### 示範影片
- `videos/fez-asset-browser-demo.mp4`（30.2 秒，1.7MB）：候選目錄 → 範例武器旋轉 → 貼圖瀏覽 → 比較模式 → 搜尋候選 → autotest。
  已抽幀目視確認非空白。

## B. 已匯入真 FEZ 素材

**無（NONE）。** 此工作區無任何已解碼 FEZ 檔案；autotest 用的是程序生成 GLB/PNG/DDS，
範例模型/貼圖全部標示 SAMPLE_NOT_FEZ。真素材要等用戶由電腦/Antigravity 提供 M009 解碼檔 + manifest，
再按 README 流程附加到候選條目。

## C. 未驗證身份與配對

- 身份未驗證（CANDIDATE）：`all11_m`、`m_face02_2H`、`m_gswd08`、`m_gswd09`、`m_gaxe44`；
  另 14 組 MDL/TEX 候選配對未到達、未建檔。
- 配對未驗證：範例劍 ↔ 範例符文貼圖 = CANDIDATE（故意唔自動 VERIFIED，示範規則）。
  目前無任何 VERIFIED 配對、無任何 CONFIRMED 身份 — 兩者都只可以由用戶親自操作產生。
- 全部候選的原始 SHA-256 = UNKNOWN、轉換工具/版本 = UNKNOWN，直至 manifest/用戶提供。

## 已知限制

見 README「已知限制」：.gltf 外部資源、DDS 非 DXT 格式只記 metadata、配對套圖係辨認輔助、
本機儲存綁瀏覽器/profile/origin、未真機驗證。

## P1 安全修復（2026-12-16，本次變更重跑）

- Fail-before：新 regression tests 對舊 code 10 fail / 43 pass。
- `npm test`：**63/63 passed**（41 既有 + 22 新增 trust-boundary/html-escape）。
- `npm run build`：exit 0。
- `node scripts/verify-security.mjs`（port 4179）：**13/13 passed** — 偽造 CONFIRMED/VERIFIED 降級＋警告、XSS payload 只作文字（無元素/屬性/執行）、搜尋＋點擊選取正常、本機 CONFIRMED 再匯入保留。
- `node scripts/verify.mjs`：**27/27 passed**，零 console/page error。
- 未測：用戶 Windows/Dell 真機、真 M009 manifest、非 Chromium 瀏覽器。限制：全新空目錄匯入唔保留 CONFIRMED/VERIFIED，要人手再確認（見 docs/LIMITATIONS-AND-UNTESTED.md）。
- 待獨立審核，P1 未宣告正式關閉。

## P1 修復第二輪（2026-12-16，總監 REQUEST CHANGES 後重跑）

- 修復：`mergeCatalog()` VERIFIED 保留加 `!identityConflict` 閘門；identity conflict 時唔 fallback 本機配對貼圖、唔繼承本機 hasFile/版本/hash。
- Fail-before：3 個新 conflict regression tests 對 PR head code **3 failed / 63 passed**（全部錯誤保留 VERIFIED）。
- `npm test`：**67/67 passed**（63 既有 + 4 新增）。
- `npm run build`：exit 0。
- `node scripts/verify-security.mjs`：**13/13 passed**；`node scripts/verify.mjs`：**27/27 passed**，零 console/page error。
- Manually verified：無，UI NOT TESTED MANUALLY。未測：Windows/Dell 真機、真 M009 manifest、非 Chromium；XSS payload 屬代表性覆蓋，唔係窮舉。
- 限制：localStorage 係 same-origin trust store，唔係對同源 script 執行／人手竄改嘅密碼學證明；邊界針對匯入 manifest 聲稱，唔針對已攻陷 origin/profile。
- 待獨立再審核，P1 未宣告正式關閉。
