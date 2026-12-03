# 咖啡 RO 單機版開發手冊

**來源與範圍：** 以官方 0.9.1 build `9742f92f6` 保存的瀏覽器程式與素材為基礎，位置在 `reference/`、`client/`。遊戲規則全部來自原版程式；本機只重新實作原本由伺服器負責的部分，所以不能保證和官方伺服器完全等價。私人存檔不納入 Git。

## 啟動與常用指令

只需要 Python 3，不需要 Docker、PostgreSQL 或 Node.js（Node 只有跑規則測試時才需要）。

**最簡單：** 雙擊專案資料夾裡的 `Play-Coffee.cmd`。它會先產生前端檔案、再啟動伺服器，並自動開啟 http://127.0.0.1:8787/。要關閉時，在那個黑色視窗按 `Ctrl+C`，或直接關掉視窗。

**手動執行**（在專案資料夾內開 PowerShell）：

| 用途 | 指令 |
|---|---|
| 產生前端檔案（修改 `prepare-client.py`、`scripts/*.js` 或 `reference/` 之後必跑） | `python -X utf8 scripts/prepare-client.py` |
| 啟動遊戲伺服器（預設 8787 埠） | `python play.py` |
| 改用其他埠，例如 8788 | `python play.py 8788` |
| 停止伺服器 | 在執行 `play.py` 的視窗按 `Ctrl+C` |
| 檢查 8787 埠是否被占用 | `Get-NetTCPConnection -LocalPort 8787 -State Listen` |
| 備份存檔 | `Copy-Item saves\state.json saves\state.manual-backup.json` |
| 用上次啟動時的備份還原（先停止伺服器） | `Copy-Item saves\state.bak.json saves\state.json` |

- **改了什麼要做什麼：**
  - 改 `game-config.js` 或 `client/local-server.js`：重新整理頁面即可。
  - 改 `prepare-client.py` 或 `scripts/` 底下被組進主程式的檔案：重跑 prepare-client，再重新整理。
  - 改 `play.py`：重啟伺服器。
- **埠被占用：** 啟動時出現 `OSError: [WinError 10048]`，代表 8787 埠已有程式在用，可以改用其他埠，或先關掉另一個 `play.py`。
- **Windows 的 Python 指令：** 若 `python` 指令不存在，改用 `py -3`。

## 調整遊戲參數

1. 用文字編輯器打開專案根目錄的 `game-config.js`。
2. 修改數值後存檔。倍率類的值 `1` 代表原版數值，例如 `expRate: 3` 就是 3 倍經驗。不需要的項目可以刪掉，刪掉等同原版數值。

   | key | 說明 | 原版 |
   |---|---|---|
   | `expRate` | 經驗值倍率：關卡內等級、角色 Base／Job 經驗 | 1 |
   | `dropRate` | 一般怪裝備掉落機率倍率；機率超過 100% 視為必掉 | 1 |
   | `dropCap` | 每場一般怪裝備掉落件數上限的倍率（原版為 4 件 × 難度倍率） | 1 |
   | `refineRate` | 精煉成功率倍率；原版 +1~+4 為 100%、+5 90%、+6 80%、+7 60%、+8 40%、+9 30%、+10 20%，最高 100% | 1 |
   | `qualityWeights` | 掉落品質權重，依序為普通、優良、稀有、史詩、傳說、遺物；數字越大越常出現 | `[55, 25, 13, 6.6, 1.5, 0]` |
   | `stats` | 角色能力值倍率，格式為 `{ key: 倍率 }`，可用的 key 見下方 | `{}` |

   `stats` 可用的 key：

   - 素質：`str` `agi` `vit` `int` `dex` `luk` `atk` `matk`（會連帶影響攻擊力、HP、迴避等衍生數值）
   - 攻擊：`damageMult` 傷害、`critChance` 爆擊率、`critMult` 爆擊傷害、`doubleChance` 二連擊、`pierceChance` 穿透、`extraProjectiles` 額外投射物（取整數）、`areaMult` 範圍、`haste` 冷卻縮減、`castHaste` 詠唱速度
   - 生存：`maxHp`、`armor` 防禦、`damageReduction` 減傷（原版上限 60%）、`flee` 迴避（原版上限 50%）、`regen` 回血、`lifesteal` 吸血、`revives` 復活次數（取整數）
   - 其他：`speedMult` 移動速度、`expMult` 關卡內經驗、`zenyMult` 金錢、`discovery` 掉寶發現、`potionMult` 藥水效果

   範例：傷害 1.5 倍、HP 2 倍、移動速度 1.2 倍：

   ```js
   stats: { damageMult: 1.5, maxHp: 2, speedMult: 1.2 },
   ```

   原版能力值為 0 的項目（例如沒有吸血裝備時的 `lifesteal`）乘以倍率仍然是 0。
3. 在遊戲頁面按 `F5` 重新整理即可生效，不用重開伺服器，也不用跑 prepare-client。
4. 寫錯語法（例如少了逗號）會讓遊戲無法連線。這時按 `F12` 打開主控台看錯誤訊息，修正後再重新整理。

**新增一個參數**（例如卡片掉落率 `cardRate`）：

1. 在 `reference/main.js` 找出相關計算中只出現一次的字串（可以用 `Select-String -Path reference\main.js -Pattern '要找的字' -SimpleMatch` 搜尋）。
2. 在 `scripts/prepare-client.py` 的「Gameplay tuning」區塊加一行，例如：

   ```python
   patch_once('原字串', '新字串，內含 (globalThis.COFFEE_CONFIG?.cardRate??1)')
   ```

   一定要寫 `??1` 預設值，因為 Worker 裡的規則引擎也會執行同一段程式。
3. 在 `game-config.js` 加上 `cardRate: 1,` 和中文說明。
4. 執行 `python -X utf8 scripts/prepare-client.py`。字串找不到或不只一處時，腳本會直接報錯中止。完成後重新整理頁面。

## 架構

```
瀏覽器（同一個分頁）
 ├─ client/build/main-BhDiOjbR.js     原版遊戲（由 prepare-client 產生並打補丁）
 │    └─ 開頭插入 scripts/local-client.js：localFetch() 與 LocalSocket
 ├─ client/local-server.js             Web Worker：本機伺服器邏輯
 │    └─ import build/native-engine.mjs  原版規則引擎（同一份 main.js 去掉畫面啟動）
 └─ game-config.js                     遊戲參數（globalThis.COFFEE_CONFIG）
            │  GET/PUT /local/state
            ▼
play.py（Python 標準函式庫）           提供靜態檔案，並讀寫 saves/state.json
```

- **API：** 原版所有 `/api/*` 呼叫都經過 `et()`。`prepare-client.py` 把其中的 `fetch` 換成 `localFetch()`，改用 postMessage 送給 Worker，回覆再包成 `Response`，讓原版的錯誤處理（`Ot`）照常運作。大廳清單原本直接呼叫 `fetch(.../lobbies)`，也一併換掉。
- **Worker 隔離的原因：** `nativeTransaction` 每次執行都會用 `Fu(doc)` 重設整個遊戲狀態，不能和畫面在同一個執行環境跑。Worker 內放的是 `scripts/native-host.mjs` 同款的最小 DOM 替身。
- **Socket：** `LocalSocket` 取代全域的 `WebSocket`。大廳與社交只回覆 `welcome`、`friends`、`channels`；魔物終結塔（`endless=1`）會直接關閉連線。
- **持久化：** Worker 一次只處理一個請求。狀態有變更時會整份 PUT 到 `play.py`，確認寫入成功才回覆遊戲；寫入失敗就還原記憶體裡的狀態並回 500。所以遊戲收到成功回覆時，資料已經在磁碟上。
- **存檔寫入：** `play.py` 先寫暫存檔並 fsync，再用 `os.replace` 換成正式檔。每次啟動時，會把上次的存檔複製成 `saves/state.bak.json`。
- **多分頁：** 存檔裡有 `serial` 欄位，`play.py` 只接受 `serial` 剛好是目前值加 1 的寫入。另一個分頁搶先寫入時，這次寫入會被拒（409）；Worker 收到後重新讀取存檔，並回 503 給遊戲，讓遊戲自己重試。
- **安全：** 只綁定 127.0.0.1；GET 會檢查 Host，PUT 會檢查 Host 和 Origin，防止其他網站讀寫存檔。

## 存檔格式 `saves/state.json`

```
{ serial, nextId,
  accounts: { id: { id, name, rev, doc, recovery } },   doc = 原版 localStorage 形式的 key→JSON 字串
  sessions: { token: accountId },
  runs:     { runId: { id, account, key, character_id, stage, request, started(ms), result } },
  writes:   { "accountId:wid": { digest, reply } },      重送回覆用，只保留最新 300 筆
  services: { "accountId:key": value },                  劇情報價、已領取、預設配置、遷移標記
  names:    { 小寫名稱: { account, character_id } } }
```

Run 只保留最新 200 筆，對應的 `story-offer:<runId>` 會一起清除。

## 遊戲參數的實作位置

頁面在主程式之前用 `<script>` 載入 `game-config.js`；Worker 在載入規則引擎之前用 `import('/game-config.js')` 載入（實際內容由 `play.py` 從專案根目錄提供）。

`sy`（掉落機率）、`Nl`（每場掉落上限）、`Rm`（素質轉換成戰鬥數值）定義在 `soul_linker-B1Cg7XXW.js`，這個 chunk 受鎖檔雜湊保護，不能修改。因此 `main.js` 改用 `localSy`／`localNl`／`localRm` 名稱匯入這三個函式，再定義同名的包裝函式。

| 參數 | 補丁位置（prepare-client.py） |
|---|---|
| `expRate` | `gainExp`（關卡內等級）、`Pw` 的 `baseMult`／`jobMult`（角色 Base／Job） |
| `stats` | 包裝 `Rm`：素質 key 在 `Rm` 之前相乘，其他 key 在 `Rm` 之後、原版上限計算之前相乘。三處能力值計算（`F5` 角色面板、`startStats`、關卡內重算）都會經過；`Tv()` 參考數值仍直接呼叫 `localRm`，不受影響 |
| `dropRate` | 包裝 `sy`；伺服器端只拿 `sy` 當物品權重比例，整體乘上倍率不影響結果 |
| `dropCap` | 包裝 `Nl`；`local-server.js` 的 `runCap` 一起放寬 `mob` 上限 |
| `refineRate` | `nc()` 查 `L5` 表後乘上倍率，上限 100 |
| `qualityWeights` | 載入時直接改寫原版品質表 `Ue[i].weight`，`MU` 擲骰時讀取的就是這份表 |

另外，`native-api.js` 的 loot 檢查允許「擊殺數 × 該怪掉落表項目數」件裝備，因為每次擊殺都會逐項擲骰，提高掉率時一次擊殺可能掉好幾件。

## 產生鏈

`scripts/prepare-client.py` 從 `reference/main.js` 用 `patch_once` 精確替換：找不到或不只出現一次就直接中止。接著附加 `second-jobs.js`、`story-save.js`，產生以下檔案：

- `client/build/main-BhDiOjbR.js`：頁面用，額外插入 `local-client.js` 並替換 `fetch`。
- `client/build/native-engine.mjs`：Worker 用的規則引擎，附加 `native-api.js` 和 `native-simulation-api.js`。
- `native-engine.mjs`（專案根目錄）：同一份引擎，給 Node 跑規則測試用。
- `client/index.html`、`client/sw.js`、`client/status.json`。

不要直接修改產生出來的檔案。以下沿用的修補都在 `prepare-client.py` 裡：

- **本機偵測懲罰：** 原版偵測到自動化工具會觸發 `Ea`／`s6`／`springTrap`，在本機網址（loopback）一律停用，由 `localLoopbackNoTrap` 判斷。
- **大型存檔編碼：** `Fx` 改成每 32768 bytes 分段處理，避免大型加密存檔超過函式參數上限。
- **戰利品結算：** 結算意圖在第一次送出前就完整保存（`localDeferSoloLoot`、`localSoloLootBody`）；關閉頁面後重開會補領；待領取的獎勵不會因為放太久而被丟棄。
- **保存順序：** 保存重試與回覆順序防護（`localSaveRetry`、`Qo`）。
- **劇情獎勵：** 由 `localStoryRewards` 處理，伺服器端由 `storyOffers`／`storyValidate` 決定實際給的物品。
- **二轉：** `localActivateSecond` 讓已通關城堡且有 promotion 的一轉角色轉為原版的 rank 2 職業。登入時由 Worker 的 `upgradeSecondJobs` 執行 `secondJobsMigrate`。

## 單機版刻意省略的部分

- **登入：** 只認帳號名稱，不儲存也不檢查密碼。
- **防作弊：** 原本伺服器的 `validate_projection`（背包和卡片守恆）、run 時鐘與擊殺數上限、`secondJobsValidate` 新手裝與轉職檢查，全部移除。仍然保留會改寫存檔內容的規則：`projectionNormalize`、`secondJobsMigrate`、`storyOffers`／`storyValidate`、所有 `op` 交易，以及 `loot`。
- **未支援功能：** 魔物終結塔、信件、排行榜、多人／社交、交易所。這些功能的 API 只回傳空結果。
- **舊資料：** 角色搬家工具、PostgreSQL 版的資料庫與 HTTP 測試已經刪除，需要時可從 Git 歷史找回。舊的 Docker volume `coffee-survivors_coffee-data` 和 `.env` 仍保留在本機，資料已遷移到 `saves/state.json`。

## 測試

規則測試用 Node 執行根目錄的 `native-engine.mjs`，所以要先跑 prepare-client：

```
node scripts/test-equipment-rules.mjs
node scripts/test-second-job-rules.mjs
node scripts/test-story-rules.mjs
node scripts/test-local-trap.mjs
node scripts/test-vault-encoding.mjs
```

- **`test-authority-rules.mjs`：** 需要私人 fixture `var/starter-projections.json`，這台電腦上沒有；它驗證的防作弊規則在單機版也已不再使用。
- **素材：** `python -X utf8 scripts/test-asset-mirror.py`；`node scripts/test-assets-ui.cjs` 需要先啟動 `play.py`（預設連 8787，可用 `COFFEE_ASSET_URL` 改網址）。
- **本機伺服器（`local-server.js`）沒有自動化測試。** 2026-12-03 用瀏覽器手動驗證過：註冊、建角、進廣場（大廳連線）、出發關卡、升級、離開並放棄、重新整理後維持登入，存檔確實寫入（rev、經驗、Job 等級）。尚未驗證：`op: loot` 結算、商店與精煉、劇情關、搬過來的舊帳號實際登入。

## 素材來源與缺漏檢查

- **資料鏈：** 固定以 build `9742f92f6` 的 `reference/sw.js`、`manifest.json`、`assets-lock.json` 為準。`scripts/mirror-official.py` 會追蹤圖集、模型、水面及故事圖的依賴。`scripts/asset-dependencies.mjs` 透過 `native-host.mjs` 載入原版的 `soul_linker-B1Cg7XXW.js:di`，取得執行時才決定的 `runitems/${id}.png` 動態路徑。
- **檢查：** `python -X utf8 scripts/mirror-official.py --check` 只檢查依賴、圖片解析和不可變檔案雜湊，有缺漏時以非零結束碼退出。
- **補抓：** 不加 `--check` 時才會下載補齊。下載先存成暫存檔，驗證通過才替換，全部通過才更新鎖檔。HTTP 200 的 HTML 錯誤頁、截斷的資料或版本不符的雜湊都不算成功。
- **不受鎖檔驗證的檔案：** `build/main-BhDiOjbR.js`、`build/native-engine.mjs`、`index.html`、`sw.js`、`status.json` 都是本機產生物。
- **需要的工具：** Python 加 Pillow、Node.js、curl。只有整理素材時才需要，玩遊戲用不到。

## 修改紀錄

- 2026-12-03：改為單機架構，移除 Docker、PostgreSQL、`standalone.py`、魔物終結塔伺服器、角色搬家工具、舊原型（`server.py`、`public/` 等），以及依賴資料庫的測試。伺服器邏輯移植到 Worker（`client/local-server.js`），存檔改成 `saves/state.json`，參數抽到 `game-config.js`。舊帳號（1 個帳號、2 筆 run、names、services）已從 PostgreSQL 匯出到新存檔。
- 2026-12-03：`game-config.js` 新增 `dropRate`、`dropCap`、`refineRate`、`qualityWeights`、`stats`；`damageRate` 改由 `stats.damageMult` 取代。用 Node 載入規則引擎驗證：空設定時與原版完全相同，各項倍率都有生效。五個規則測試通過。尚未在瀏覽器實際打一場確認掉落與精煉。
- 2026-12-03 以前：Docker／PostgreSQL 版的二轉、劇情結算、authority、戰利品補領、搬家工具等驗收矩陣與紀錄，請用 `git log` 查看，或執行 `git show 13b4677:DEVELOPMENT.md` 看舊版手冊。
