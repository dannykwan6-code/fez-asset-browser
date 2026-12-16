# MUSE-06 — FEZ Asset Browser 原始素材瀏覽器

獨立 TypeScript + Three.js + Vite 工具，供 FEZ Reborn 團隊瀏覽、辨認、分類、管理原始遊戲素材（Visual Nostalgia 工作流程）。
**不修改** FEZ-Reborn 主遊戲、M009/M010 工具、MUSE-04/05/07；無共用可變程式碼。

## 現況（講清楚）

- **目前未有任何真 FEZ 素材匯入。** 已知候選 `all11_m`、`m_face02_2H`、`m_gswd08`、`m_gswd09`、`m_gaxe44`
  以 **CANDIDATE** 種子條目存在（來源 `M009 (Antigravity) — file not yet imported`，原始/轉換 SHA 皆 UNKNOWN）。
- 另有 14 組 M009 已解碼 MDL/TEX 候選配對預期由用戶電腦 / Antigravity 提供，名稱與檔案不在此工作區，工具內有說明欄。
- 內置 2 個程序範例模型 + 2 張程序範例貼圖，全部標示 **SAMPLE_NOT_FEZ（非 FEZ 素材）**，只用來證明功能。
- 本工具**不破解 PAK**、不修改/猜測 M009 parser、**永不猜測身份**。原始 `.pak/.mdl/.tex/.ans/.bsd` 匯入會被拒絕並說明原因。

## 點行（Windows）

需要 Node.js（建議 20+）。喺 PowerShell：

```powershell
cd fez-asset-browser
npm install
npm run dev
```

然後瀏覽器開 <http://127.0.0.1:5178>。
Production build：`npm run build`（輸出 `dist/`），預覽 `npm run preview`（<http://127.0.0.1:4178>）。
測試：`npm test`（Vitest）。瀏覽器驗證：`npm run build` 後 `node scripts/verify.mjs`。
開 `http://127.0.0.1:5178/?autotest=1` 會自動跑完整功能自測並顯示結果。

## 點餵真 M009 檔案入嚟（核心工作流程）

1. 喺你部電腦用 M009 / Antigravity 解碼，輸出 **GLB**（模型）+ **PNG 或 DDS**（貼圖）。
   如可以，連同一個 **manifest JSON**（格式見下）一齊輸出，寫明原始檔 SHA-256、derived-from、轉換工具同版本。
2. 喺工具左邊揀對應候選條目（例如 `m_gswd08`），將 GLB 拖入畫面（或按右邊「附加檔案到此條目」）。
   身份保持 **CANDIDATE**；只會填入**轉換檔 SHA-256**、部件/頂點/三角面數同版本 v1。
3. 貼圖同樣附加/匯入；名稱相似會自動建議配對，但狀態只會係 **CANDIDATE**。
   你親自核對啱先按「標記配對 VERIFIED」。
4. 睇清楚係邊件武器/邊套外觀之後，先喺右邊將身份改做 **CONFIRMED（用戶確認）**，加標籤/收藏。
5. 定期按「匯出目錄 JSON」備份（見下「儲存與備份」）。

## 四條硬規則（已實作 + 有測試）

1. **原始 vs 轉換分開**：`originalSha256`（原始 MDL/TEX/PAK）與 `derivativeSha256`（轉換 GLB/PNG/DDS）係兩個欄，
   UI 分別標示「原始 SHA-256」/「轉換檔 SHA-256」。轉換產物記 `derivedFrom` + `conversionTool` + `conversionVersion`；
   唔知就係 **UNKNOWN**（null），永不虛構。種子候選原始 SHA 保持 null，直至 manifest/用戶提供。
2. **配對狀態**：每對模型↔貼圖有 `VERIFIED / CANDIDATE / UNKNOWN`。名稱相似自動建議**最多 CANDIDATE**；
   只有用戶明確操作先可以 VERIFIED。狀態會顯示、持久化、入 JSON/CSV。**信任邊界**：匯入 JSON/manifest 入面嘅 CONFIRMED/VERIFIED 只係聲稱，唔係證明 — 匯入時會降級 CANDIDATE 並警告，只有同本機已有嘅人手確認紀錄吻合先保留；匯入去全新空目錄要人手再確認。
3. **重複匯入唔靜默覆蓋**：同名/同條目再匯入不同內容 → 建立**新版本**（v2、v3…），舊版連 SHA/大小/時間保留；
   右邊「版本歷史」可預覽任一版，亦可與目前版並排比較。**相同內容**再匯入會明確去重通知，唔建新版本（設計決定）。
4. **真持久化**：收藏、標籤、目錄、配對狀態、版本、provenance 全部持久化，reload 同 JSON 匯出→匯入後保留（有 autotest + 真 reload 驗證）。

## 功能一覽

- **角色/武器瀏覽**：分類頁籤（全部/角色/武器/貼圖/★收藏）、即時 3D 預覽、旋轉/縮放/平移、視角預設（等角/正面/側面/俯視）、線框、名稱/來源/部件數。
- **貼圖瀏覽**：縮圖、尺寸、格式、檔名；DDS 解析 header（DXT1/DXT3/DXT5）並真解碼預覽（BC1/BC2/BC3 自行解壓）。
- **目錄**：搜尋（名稱/檔名/標籤/SHA/來源）、身份/來源/已有檔案篩選、收藏、自訂標籤、匯出 JSON + CSV、重新匯入 JSON/manifest（合併，唔重複、唔丟本地版本）。
- **比較模式**：左右並排兩個 3D 視窗（或同一條目兩個版本），可同步鏡頭；下方對照表（身份/分類/來源/部件/頂點/三角面/配對狀態/原始與轉換 SHA/版本）。
- **匯入**：拖放 + 檔案選擇；`.glb/.gltf`、`.png/.jpg/.webp/.dds`、manifest `.json`；即時計 SHA-256（WebCrypto）。
- **Asset Adapter**：`AssetAdapter` interface；`GlbImageAdapter`（真用）+ `FezM009Adapter`（manifest 驅動擴充點，
  只接受已解碼檔案 + manifest，拒絕原始容器，唔猜解碼/身份）。

## Manifest 格式（M009 輸出建議）

完整 JSON Schema：[`docs/catalog.schema.json`](docs/catalog.schema.json)。最小例子：

```json
{
  "format": "fez-m009-manifest",
  "version": 1,
  "entries": [
    {
      "name": "m_gswd08",
      "type": "weapon",
      "source": "M009 (Antigravity)",
      "identityStatus": "CANDIDATE",
      "originalSha256": "<原始 MDL 檔的 SHA-256，唔知就 null>",
      "derivedFrom": "m_gswd08.mdl",
      "conversionTool": "<工具名，唔知就 null>",
      "conversionVersion": "<版本，唔知就 null>",
      "pairedTexture": "m_gswd08_tex",
      "pairingStatus": "CANDIDATE",
      "tags": ["M009"]
    },
    { "name": "m_gswd08_tex", "type": "texture", "source": "M009 (Antigravity)",
      "identityStatus": "CANDIDATE", "originalSha256": null,
      "derivedFrom": "m_gswd08.tex", "conversionTool": null, "conversionVersion": null }
  ]
}
```

匯入 manifest 會合併入現有目錄：同名種子候選會被豐富（原始 SHA、provenance、配對），唔會重複建檔；
manifest 宣告的配對無寫狀態時預設 **CANDIDATE**，唔會自動 VERIFIED。
舊格式單一 `sha256` 欄會被當作**轉換檔** hash，永不當原始 hash。

## 儲存與備份（重要）

| 資料 | 存放位置 | 說明 |
|---|---|---|
| 目錄 metadata（條目、收藏、標籤、身份、配對狀態、版本紀錄、provenance、兩個 SHA） | `localStorage`（key `fez-asset-browser-catalog-v1`） | 細、即時保存 |
| 匯入檔案本體（每個版本一個 blob） | `IndexedDB`（db `fez-asset-browser`，store `blobs`） | reload 後模型/貼圖仍在 |

**限制**：兩者都綁定**同一瀏覽器 + 同一 profile + 同一 origin（port）**。清除網站資料、換瀏覽器、換 port
（5178 dev vs 4178 preview 係兩個 origin！）都會睇唔到舊資料。IndexedDB 容量受瀏覽器配額限制。

**備份方法**：定期按「匯出目錄 JSON」保存 `fez-asset-catalog.json`（含全部 metadata/版本/配對/收藏/標籤，
但**不含檔案本體**）。還原：開工具 →「匯入檔案」揀返個 JSON → 目錄還原；檔案本體按
`derivativeSha256`/檔名重新附加即可（附加時會核對 hash 並建版本）。原始 GLB/PNG 檔案本身請另外喺電腦備份。

## 已知限制

- 未有真 FEZ 素材檔案（見上）；所有身份/配對未驗證，直至用戶餵檔 + 親自確認。
- `.gltf` 若引用外部 `.bin`/貼圖檔，瀏覽器無法一併讀取 — 請用單檔 `.glb`。
- DDS 預覽解碼支援 DXT1/DXT3/DXT5（base mip）；其他 FourCC（如 ATI2/BC7）只記錄 metadata 並明示未支援預覽。
- 配對貼圖預覽會套用到模型全部材質（tint 歸白以便睇清），係辨認輔助，唔係還原原始材質分配。
- 本機儲存綁瀏覽器/profile/origin（見上）；無雲端同步、無多人協作。
- 未喺用戶 Windows 真機驗證（headless Chromium 已驗證，見 TEST-REPORT.md）。

## 專案結構

```
src/types.ts      資料模型（身份/配對/版本/provenance）
src/catalog.ts    純邏輯：種子、搜尋篩選、配對建議、版本、匯出/匯入、CSV、manifest 驗證
src/dds.ts        DDS header 解析 + DXT1/3/5 解碼
src/adapters.ts   AssetAdapter：GlbImageAdapter + FezM009Adapter
src/storage.ts    localStorage + IndexedDB
src/samples.ts    程序範例（SAMPLE_NOT_FEZ）
src/viewer.ts     Three.js 視窗（orbit/視角/同步鏡頭/配對套圖）
src/main.ts       UI + 匯入管線 + autotest
tests/            Vitest（41 tests）
scripts/          verify.mjs（截圖+reload+autotest）、record-demo.mjs（示範片）
docs/             catalog.schema.json
screenshots/      驗證截圖
videos/           示範影片
```

## Public archive (MUSE-ARCHIVE-01, 2026-12-16)

This repository is a public archive of the MUSE-06 Asset Browser for independent
review. **No open-source licence is granted** for this code; all rights are
reserved unless a licence file is added later (see `docs/ATTRIBUTION.md`).
Binary evidence (screenshots, demo video) is **NOT UPLOADED**; the excluded
files are inventoried with sizes and SHA-256 hashes in `docs/EVIDENCE.md`
(NOT UPLOADED does not mean verified).

Setup and tests (Node.js 20+ recommended):

```bash
npm install
npm run dev     # http://127.0.0.1:5178
npm test        # Vitest unit tests
npm run build   # typecheck + production build into dist/
```

Archive documentation: `CHANGELOG.md`, `docs/ARCHITECTURE.md`,
`docs/EVIDENCE.md`, `docs/TEST-RESULTS-ARCHIVE.md`,
`docs/LIMITATIONS-AND-UNTESTED.md`, `docs/ATTRIBUTION.md`,
`docs/IMPLEMENTATION-REPORT.md`.
