# HANDOFF

## 核心元資料 (Metadata)
- **Repository**：`lianghao02/kid-stock-monopoly`
- **Branch**：`main`
- **Commit SHA**：`efebca2`（本輪 48 則主新聞＋12 則獨立盤中突發插播位於工作目錄待確認提交）
- **Skill Version**：v1.0.0
- **Task Type**：HANDOFF
- **Local Path Hint**：`kid-stock-monopoly`

---

## 目前狀態
截至 2026-12-02，**AGY 與 Codex 平行協作已無縫合流完成，全套 9 檔 42/42 自動化測試、正式建置（PWA 預快取 59 entries / 1757.40 KiB）與 Chromium Playwright `1024×680` 總驗收全數通過**：
1. **內容倍增（AGY）**：主新聞庫擴至 **48 則（144 條盤中分支）**＋新增 **12 則獨立盤中突發插播（`BREAKING`）**，通過 Gate A 1,000 局市場模擬與 Gate B 400 局多空策略對照＋讀新聞 A/B 價值驗證。
2. **A+B 雙層語音播報（AGY）**：`src/platform/voice.ts` 支援 `PRE_RECORDED_VOICE_IDS` 預錄 MP3 優先＋瀏覽器台灣繁中（`zh-TW`）四主播差異化音調／語速自動備援、`GameAudioEngine.setBgmDucking` 背景音樂自動壓低、獨立語音開關持久化、快報彈窗「聽主播念／停止播報」按鈕與切頁即停。
3. **12 組新聞動態小劇場＋7 組介面微動畫（Codex 繪製、AGY 串接驗收）**：`src/core/sceneAnims.ts` 完成全部 66 則事件至 12 組場景映射，`src/ui/newsSceneArt.ts` 與 `src/ui/styles/animations.css` 完整掛載於開盤／盤中快報與主畫面，支援 `@media (prefers-reduced-motion: reduce)` 無障礙降級。

目前全部變更已獲使用者同意提交並推送至 `origin/main`，由 GitHub Actions 自動更新 GitHub Pages，供實體 iPad 實機體驗。

### 給 Codex 的接手斷點（遊戲動畫與微互動升級）

1. **沿用本機工作目錄（`D:\Development\GitHub\kid-stock-monopoly`）**：
   - 先用 `git status --short` 確認目前 48 則主新聞＋獨立盤中突發插播成果（或確認使用者是否已先請 AGY 提交）。
   - 核心引擎與數值已全數平衡校準完成，**本輪 Codex 專注於 `src/ui/` 的視覺動態效果、過場與微互動**，絕不動 `src/core/` 規則、PRNG 消耗序或 `v4` 存檔結構。
2. **建議實作的 7 組高體感動畫（面向國小親子＋iPad Safari 60fps）**：
   - **① 盤中「突發插播」緊急播報入場**：針對 `[data-testid="midday-news-overlay"][data-breaking="true"]` 與 `[data-testid="news-card-midday"][data-breaking="true"]`，加上暖紅警示光條掃過、徽章彈入與輕量播報入場感（與一般開盤／盤中做出體感區隔）。
   - **② 方案 A 主角圓章換人與電腦說話氣泡**：針對 `.seat-hero__ring`（換手時彈性放大＋金環呼吸光暈）、`.seat-hero__bubble`（電腦講俏皮話時橫向彈出展開）。
   - **③ 公司卡漲跌跳價與買賣成交回饋**：針對 `.stock-card--rise`、`.stock-card--fall`、`.stock-card--trade` 與 `.stock-card__price` / `.stock-card__flash`（價格跳動縮放回饋、買賣浮字上飄淡入、紅漲金芒／綠跌微震）。
   - **④ 撲滿與「可用現金」金額變化反饋**：針對 `.hud-cash-card`、`[data-testid="cash-piggy"]`、`[data-testid="hero-cash-pill"]`（現金增減時撲滿輕晃＋發股息／撲滿利息金光閃爍；低於 `$200` 柔和暖橘呼吸提示）。
   - **⑤ 股票拆股（1 張變 2 張）慶賀橫幅**：針對 `[data-testid="stock-split-banner"]`（橫幅彈入＋卡片分身光影／微粒閃爍）。
   - **⑥ 生活消費小卡與結算貼紙**：針對 `[data-testid="life-card-modal"]`（卡片登場彈出）與 `.summary-sticker`（快樂貼紙、預備金盾牌蓋章彈落感）。
   - **⑦ 結算頁頒獎台入場**：針對 `.summary-card` 與 `.summary-card--winner`（依序微錯峰浮入＋冠軍卡柔和金光掃過）。
3. **動畫實作不可逾越之 5 條邊界契約**：
   - **只動表現層**：僅修改 `src/ui/`（CSS keyframes / 輕量 DOM class 觸發），嚴禁改動 `src/core/`、`src/platform/storage.ts` 或破壞既有 `data-testid`。
   - **iPad 效能與零破版**：優先使用 GPU 合成屬性（`transform` / `opacity`），嚴禁在 `1024×680` 產生任何 `overflowX > 0`、`overflowY > 0`、容器裁切或按鈕小於 `48×48px`。
   - **互動不阻塞**：單次回饋時長建議 `220ms～550ms`，不得鎖住使用者點擊或與既有 1,000／1,500 ms 電腦回合節奏衝突。
   - **強制無障礙降級**：所有新增動畫須在 `@media (prefers-reduced-motion: reduce)` 下優雅關閉或改為純靜態呈現。
   - **驗收門檻**：完成後須跑通 `npm run typecheck`、`npm test`（8 檔 39/39）、`npm run build`，並於 Playwright `1024×680` 驗證零捲動／零裁切與 `prefers-reduced-motion: reduce` 正常運作。

### 前輪整合重點摘要（30 項素材已上線於 `37092db`／iPad 字級與方案 A 已上線於 `efebca2`）

1. **17 張新插圖全數掛載（全採 `./art/*.webp` 相對路徑）**：
   - `src/ui/icons.ts` 新增 `renderMusicSvg`、`renderPiggyArt`、`renderLifeCardArt`、`renderStockSplitArt`、`renderBadgeArt`、`renderNewsCategoryArt`。
   - `MainGameView.ts` 現金撲滿掛載 `piggy-bank.webp`，現金 `< $200` 自動切換 `piggy-low.webp`（`data-piggy-state="low"`）。
   - `OverlayModals.ts` 掛載 6 張新聞分類頭版插圖、6 張生活消費小卡插圖、拆股慶賀橫幅 `stock-split.webp` 與收盤撲滿利息圖 `piggy-bank.webp`。
   - `SummaryView.ts` 掛載快樂貼紙 `badge-happy.webp` 與預備金盾牌 `badge-shield.webp`，並微調 `.summary-card` 內距確保結算卡片在 `1024×680` 零裁切。
2. **雙層 `GameAudioEngine` 與獨立背景音樂開關**：
   - `src/core/types.ts` 擴充 `SfxEvent` 新增 `SPLIT`、`LIFE_CARD`、`HAPPY`（共 12 事件），`UserPreferences` 新增選填 `bgmMuted?: boolean`（向後相容既有 `stock-kids:prefs:v3`）。
   - `src/platform/audio.ts` 改為 Web Audio API `fetch + decodeAudioData` 預載 12 支短音效與 `bgm-newsroom.mp3`，載入或解碼失敗自動降級回 12 組合成音備援；背景音樂具獨立靜音開關、`AudioBufferSourceNode` (`loop = true`) 無縫循環，以及 `visibilitychange`/`pageshow` 前背景自動暫停與喚醒。
   - `src/core/stateMachine.ts` 僅於階段轉換時派發 `SPLIT`、`LIFE_CARD`、`HAPPY`，避免重繪或續局重複播放。
   - `SetupView.ts`、`MainGameView.ts`、`OverlayModals.ts`（規則選單）三處同步提供背景音樂與音效獨立開關，`appController.ts` 所有 `saveUserPreferences` 寫入點均持久化 `bgmMuted`。
3. **PWA 離線預快取與 GitHub Pages 子路徑相容**：
   - `vite.config.ts` 之 Workbox `globPatterns` 已納入 `mp3`；正式建置 `dist/sw.js` 實測包含 13 支 MP3 與 34 張 WebP（共 59 entries，`1689.96 KiB`），且全專案零寫死 `/art/` 或 `/audio/` 絕對路徑。

### 本輪素材清單

插圖位於 `public/art/`，共 285,452 bytes。17 張均為指定尺寸的 WebP，單張均低於 30 KB。道具及徽章使用暖紙底，新聞插圖使用滿版構圖。

| 檔名 | 尺寸 | 大小（bytes） | 對應位置或事件 |
|---|---:|---:|---|
| `life-dino.webp` | 256×256 | 13,444 | 恐龍模型｜LC_WANT_DINO |
| `life-park.webp` | 256×256 | 15,726 | 遊樂園｜LC_WANT_PARK |
| `life-skate.webp` | 256×256 | 12,550 | 溜冰鞋｜LC_WANT_SKATE |
| `life-bike.webp` | 256×256 | 12,498 | 腳踏車｜LC_NEED_BIKE |
| `life-bag.webp` | 256×256 | 11,688 | 書包｜LC_NEED_BAG |
| `life-shoe.webp` | 256×256 | 13,438 | 運動鞋｜LC_NEED_SHOE |
| `piggy-bank.webp` | 256×256 | 10,540 | 現金欄與撲滿利息 |
| `piggy-low.webp` | 256×256 | 7,472 | 手邊現金低於 200 元 |
| `stock-split.webp` | 320×200 | 9,370 | 1 張變 2 張通知 |
| `badge-happy.webp` | 192×192 | 5,664 | 快樂貼紙 |
| `badge-shield.webp` | 192×192 | 9,280 | 預備金過關貼紙 |
| `news-international.webp` | 360×180 | 29,182 | INTERNATIONAL |
| `news-disaster.webp` | 360×180 | 27,140 | DISASTER |
| `news-manmade.webp` | 360×180 | 27,104 | MANMADE |
| `news-politics.webp` | 360×180 | 27,168 | POLITICS |
| `news-economy.webp` | 360×180 | 26,832 | ECONOMY |
| `news-corporate.webp` | 360×180 | 26,356 | CORPORATE |

音訊位於 `public/audio/`，共 600,326 bytes。13 支均已驗證為 44.1 kHz 單聲道 MP3。短音效 128 kbps、合計 138,856 bytes，解碼起音符合 15 ms 以內，實測約 −12.5 dBFS RMS。背景音樂採 96 kbps，解碼 38.4 秒，實測約 −22.5 dBFS RMS，已檢查解碼後首尾接點。Safari 實際播放、開關與離線流程待串接後驗證。

| 檔名 | 事件或用途 | 時長（秒） | 大小（bytes） |
|---|---|---:|---:|
| `sfx-click.mp3` | CLICK | 0.08 | 2,550 |
| `sfx-news.mp3` | NEWS | 0.60 | 10,492 |
| `sfx-buy.mp3` | BUY | 0.45 | 8,402 |
| `sfx-sell.mp3` | SELL | 0.40 | 7,566 |
| `sfx-market-up.mp3` | MARKET_UP | 0.65 | 11,327 |
| `sfx-market-down.mp3` | MARKET_DOWN | 0.65 | 11,327 |
| `sfx-dividend.mp3` | DIVIDEND | 0.80 | 13,835 |
| `sfx-split.mp3` | SPLIT（已串接） | 0.90 | 15,507 |
| `sfx-life-card.mp3` | LIFE_CARD（已串接） | 0.45 | 8,402 |
| `sfx-happy.mp3` | HAPPY（已串接） | 0.60 | 10,492 |
| `sfx-warning.mp3` | WARNING | 0.50 | 9,238 |
| `sfx-victory.mp3` | VICTORY | 1.80 | 29,718 |
| `bgm-newsroom.mp3` | 獨立背景音樂 | 38.40 | 461,470 |

## 本輪目標
本輪完成「動物小鎮報社」視覺改版與兒童閱讀層級，包含規則改寫、版面、圖示及原創插畫。繼承第二階段 Step 2（局長與 v4 存檔）及 Step 3（兩日事件鏈）。第一階段已完成的基準如下。
1. **第 4、8 天收盤簡化除息**：發放現金的同時扣除完全相同金額的股價（總資產精確守恆、不計入虛假回撤、受 `$30` 股價下限保護並同步下調持有者平均買價），消除「除息前搶買無風險套利」與單買太陽能碾壓全場的問題。
2. **24 則均衡新聞庫＋每 5 天多空段落校準**：擴充至 24 則（6 大分類各 4 則、`BULL / NEUTRAL / BEAR` 全天均衡各 8 則），引擎背後每 5 天抽一段市場盤勢（同向新聞權重 `4:1`，仍保留異向個股新聞），畫面不貼「偏多／偏空」標籤。
3. **平衡熊改按單檔市值占總資產比例分散**：以單檔持股占總資產 `22%` 為軟上限，並在多檔壞消息時提高現金安全墊；三隻電腦均嚴格只讀取公開資訊。
4. **親子閱讀節奏預設手動（`MANUAL`）**：開局與規則選單雙處提供「📖 手動翻頁／⚡ 自動倒數」切換並持久化；手動模式下早盤新聞、盤中突發與收盤結算均不自動翻頁。
5. **全介面 100% 兒童白話化**：全面移除給孩子看畫面中的大人金融黑話（`做多、做空、偏多、偏空、多頭、空頭、利多、利空、除息、最大回撤、停損、均價、未實現、獲利了結`），改用「買進／賣出／先等等」「好消息 ☀️／不一定 ⛅／壞消息 ⛈️」「中途最多跌過」「賠錢賣出」「平均買價」「發股息（現金入袋）」與直觀說明。
6. **升級 `schemaVersion: 3` 存檔隔離與三大 Gate 驗證**。

## 基準與已確認事實 (Baseline & Confirmed Facts)
- **技術棧**：Vite 6 + TypeScript（strict + `noUncheckedIndexedAccess`）+ 純分區 DOM/SVG + `vite-plugin-pwa`（Workbox `generateSW`、`navigateFallback: 'index.html'`、零外部 CDN）。
- **核心引擎架構**：`src/core/` 100% 零 DOM 依賴、全專案禁用 `Math.random()`（統一 Mulberry32 可序列化 PRNG `src/core/rng.ts`）。
- **核心數值基準（v3）**：
  - 初始資金 `$1,000`（整數，10 倍數）、股價區間 `[30, 250]`、單檔上限 `10` 張、低現金黃燈提示 `< $200`。
  - 配息日改為第 **4、8 天收盤**（簡化除息：現金入帳＝股價扣減、`$30` 下限保護、同步下調持有者 `avgCostByStock`）。
  - 5 檔股票維持 `MILK`（★☆☆ 起 90 配 10）、`SOLAR`（★☆☆ 起 120 配 20）、`SHIP`（★★☆ 起 110 配 10）、`ROBO`（★★★ 起 120 配 10）、`ROCKET`（★★★ 起 130 配 0）。
  - **24 則原創事件**（6 大分類各 4 則、`BULL / NEUTRAL / BEAR` 各 8 則）× 每則 3 條盤中分支（差異化權重）＝ **72 條盤中劇本**；單層權重池 ☀️ 利多平盤／下跌實測 `13.0%`。
  - 每 5 天一段背景多空盤勢（`firstHalf` 第 1～5 天、`secondHalf` 第 6～10 天，同向新聞抽選權重 `regimeMatchWeight: 4`，異向 `1`，不放回抽樣）。
- **存檔與相容**：目前使用 `stock-kids:save:v4` 與 `schemaVersion: 4`。從 `stock-kids:save:v3` 驗證原始 checksum 後遷移，寫入成功才移除舊 key。偏好沿用 `stock-kids:prefs:v3`，壞檔備份為 `stock-kids:corrupt_backup_v4`。
- **本機試玩指令（Windows cmd.exe）**：`cd /d D:\Development\GitHub\kid-stock-monopoly` → `npm run preview -- --host`。

## 已完成 (Completed)
1. **核心資料結構與存檔升級 (`v3`)**：完成 `src/core/types.ts`、`src/core/config.ts`、`src/core/contracts.ts`、`src/platform/storage.ts`。
2. **簡化除息與多空段引擎**：重寫 `src/core/marketEngine.ts` 之 `settleDividends` 與 `simulateMarketSeries`，以及 `src/core/stateMachine.ts` 之 5 天盤勢段與除息不計假回撤結算。
3. **24 則多空均衡事件庫與電腦策略升級**：完成 `src/core/events.ts`（24 則全天期望校準與權重抽樣）與 `src/core/botPolicies.ts`（平衡熊改按市值比例分散、三策略與文案全面兒童白話化）。
4. **預設手動翻頁與全 UI 兒童白話化**：完成 `src/ui/icons.ts`、`newsTerminal.ts`、`appController.ts`、`SetupView.ts`、`MainGameView.ts`、`TradeModal.ts`、`OverlayModals.ts`、`SummaryView.ts`（開局與規則選單雙處切換手動／自動翻頁；收盤分開呈現行情漲跌與簡化發股息白話說明；全 UI 零大人金融黑話）。
5. **專案規範與三大自動化測試升級**：更新 `AGENTS.md`、`tests/sim/sim-market.test.ts`、`tests/sim/sim-bots.test.ts`、`tests/unit/fsm-and-storage.test.ts`，並通過全部自動化與 Playwright 實測。
6. **第二階段 Step 1（四槽動態文案系統＋四位主播修正）**：
   - 新增純函式模組 `src/core/flavorCopy.ts`（獨立 FNV-1a 雜湊、不碰主 `rng`、僅讀公開已發生事實、填入名稱／金額／口癖後嚴格檢查字數上限）。
   - 實作四槽：電腦行動口白（≤ 18 字、每拍最多 1 隻講俏皮話且停頓微調為 `1,500ms`、進度條與計時器同步；點名真人限公開交接且絕不提現金／賠錢／排名、電腦互虧以角色習慣為梗，10 天局共用額度 ≤ 4 則）、市場即時驚嘆句（≤ 28 字，開盤／盤中手動與自動皆可見，嚴格分開「好消息跌了」與「好消息沒動」，`$30` 地板僅在首次跌落時觸發）、收盤主播結語（≤ 36 字，涵蓋六類走勢＋發股息前夕優先，取代收盤彈窗重複內文標題）、四位主播 `anchorId`（`owl / fox / penguin / shiba` 各 6 則、補齊企鵝與柴犬頭像 SVG、每人每天口癖最多 1 次、同句冷卻 ≥ 2 天）。
   - 維持 `v3` 存檔相容：新增選填欄位 `flavorState` 與暫態文案欄位，載入舊 v3 存檔先原樣驗過 checksum 再補預設值與主播 ID。
   - 新增 `tests/unit/flavor-copy.test.ts`（7 項測試全過），總測試提升至 **23 / 23 PASS**，並通過 `1024×680` 最擠案例內部防 `overflow: hidden` 裁切 E2E 實測。

7. **第二階段 Step 2（快局與存檔遷移）**：開局可選 5／10 天，預選 10 天。快局 15 拍、每人 10 次交易，抽單一盤勢段並於第 3 天收盤發股息。10 天局第 4、8 天發股息。進度、交易提示、日期相關電腦策略及結算共用局規則。有效 v3 殘局沿用 10 天與原本的新聞規則，原始 v3 在新檔寫入失敗時仍可續玩。
8. **第二階段 Step 3（兩日事件鏈）**：颱風停航、火箭訂單傳聞、鮮奶外銷試喝各有兩種結局。只在指定盤中分支開場，下一日開盤才抽結局，沿用一般開盤的一次亂數抽選。每局最多一組，最後一天不開新鏈。待續狀態和當日事件快照與遊戲進度一起落盤，實際遊戲與市場模擬共用開盤事件入口。
9. **動物小鎮報社視覺改版**：新繪報社主圖、十張角色頭像、五張公司圖章、結算獎盃、應用程式圖示及共用介面圖示。重排所有遊戲階段、即時新聞、股價、交易及結算。規則拆為「先讀開盤新聞」「輪流買、賣或等等」「收盤看結果」，並用箭頭和方向文字提示漲跌。新聞與主要規則正文固定 17 px，關鍵金額另以大字呈現。
10. **理財鐵三角＋動態拆股＋SW 自動更新**：
    - **SW 自動更新**：`src/platform/pwa.ts` 補上 `controllerchange` 監聽，新版 SW 接管時自動重整一次（不影響 `localStorage` 殘局），避免改版後卡舊快取。
    - **撲滿小利息（存錢）**：發股息日同場結算（`< $200 → $0`、`$200～$590 → +$10`、`≥ $600 → +$20` 封頂），單獨計入 `stats.totalInterest`，並呈現於收盤發股息卡片與結算成績單。
    - **漲破 `$250` 拆股（動態市場驚喜）**：`applyStockSplitsAfterSession` 偵測未截斷價 `> $250` 時自動拆成 1 張變 2 張（價折半維持 `$10` 刻度、張數翻倍、平均買價減半、總資產 100% 守恆、拆後最高容許 40 張但不得再超買），並於彈窗顯示慶賀橫幅。
    - **輕量生活消費小卡（消費與預備金）**：新增 `src/core/lifeCards.ts`，5 天快局第 2 天出 1 張「想要卡」（自願二選一，快樂貼紙不加減資產排名），10 天局第 3 天出「想要卡」、第 7 天出「需要卡」（預備金考驗，現金不足扣至 `$0` 絕不強賣股票並記預備金不足進結算聊聊）；三隻電腦依性格同步反應。
    - 完整相容既有 `v4` 與舊 `v3` 遷移存檔（新增欄位均為選填，舊 v3 遷移局保持原規則零漂移）。
11. **30 項視覺與音訊素材整合＋獨立背景音樂開關＋MP3 離線預快取**：
    - 掛載全部 17 張新 WebP 插圖（生活卡×6、撲滿正常/低水位×2、拆股×1、結算貼紙×2、新聞頭版×6）並完成 `1024×680` 版面微調。
    - 將 12 支短音效 MP3 與 1 首 38.4 秒 BGM 接入 `GameAudioEngine`（含合成音自動備援、獨立 BGM 靜音開關與偏好持久化、前背景自動暫停喚醒）。
    - 將 `mp3` 加入 `vite.config.ts` Workbox `globPatterns`，新增 `tests/unit/media-assets.test.ts`（3 項測試）並更新 `tests/unit/fsm-and-storage.test.ts` 偏好相容斷言。
12. **iPad 閱讀字級放大＋高對比可用現金＋方案 A 無文字框主角圓章人物區**：
    - `src/ui/styles/tokens.css` 將繁體中文系統字型 `'PingFang TC'` / `'Hiragino Maru Gothic ProN'` 調至首位並提升全站字級階梯。
    - `src/ui/newsTerminal.ts` 與 `src/ui/styles/newsroom.css` 移除開盤多餘待播佔位框、放大新聞標題（`21.4px`）／正文（`19.4px` 深墨色）／影響公司氣象標籤（`15px` 寬鬆換行）與快報彈窗字級（標題 `24.5px`／正文 `19.4px`）。
    - `src/ui/views/MainGameView.ts` 與 `src/ui/styles/newsroom.css` 將頂部現金格改為亮暖金高對比「可用現金」錢包卡（低於 `$200` 自動轉暖橘警示），並將人物列改版為方案 A：左側當前回合主角大圓頭像（`56px`）＋直掛可用現金膠囊（電腦回合改顯示橫向俏皮話氣泡且不洩露現金），右側其餘角色縮為純圓形頭像（`42px`）＋無框名字。
13. **主新聞庫擴充至 48 則＋12 則獨立盤中突發插播**：
    - 新增 `src/core/eventsExtra.ts`，新增 24 則全新原創主新聞（`E25`～`E48`，含 72 條分支，合併全庫達 **48 則主新聞 × 144 條分支**，六大分類各 8 則、`BULL/NEUTRAL/BEAR` 各 16 則、四主播各 12 則）與 12 則獨立盤中突發插播（`B01`～`B12`，`kind: 'BREAKING'`）。
    - `src/core/config.ts` 新增 `middayBreakingChance: 0.22`，`src/core/events.ts` 於盤中未觸發兩日事件鏈且非事件鏈結局日（且為新版 v4 局 `story !== null`）時不放回機率插播，尾盤收盤沿用插播受影響標的延續消化；以選填 `usedBreakingIds` 追蹤防同局重複，完整相容既有 v3/v4 存檔。
    - `src/core/flavorCopy.ts`、`src/ui/icons.ts`、`src/ui/newsTerminal.ts`、`src/ui/views/OverlayModals.ts`、`src/ui/styles/newsroom.css` 補齊 `BREAKING` 專屬主播驚嘆句、「突發插播」紅橘徽章與 `data-breaking="true"` 動畫掛點。

## 異動檔案 (Changed Files)
本輪 30 項素材整合新增或更新的檔案：
- 素材：`public/art/`（新增 17 張 WebP）、`public/audio/`（新增 13 支 MP3）
- 核心與平台：`src/core/types.ts`、`src/core/stateMachine.ts`、`src/platform/audio.ts`、`src/platform/storage.ts`、`vite.config.ts`
- 介面：`src/ui/icons.ts`、`src/ui/appController.ts`、`src/ui/views/SetupView.ts`、`src/ui/views/MainGameView.ts`、`src/ui/views/OverlayModals.ts`、`src/ui/views/SummaryView.ts`、`src/ui/styles/newsroom.css`
- 測試與交接：`tests/unit/media-assets.test.ts`、`tests/unit/fsm-and-storage.test.ts`、`HANDOFF.md`

第一、二階段新增或更新的檔案：
- 規範與交接：`AGENTS.md`、`HANDOFF.md`、`IMPLEMENTATION_PLAN.md`
- 核心引擎：`src/core/types.ts`、`src/core/config.ts`、`src/core/contracts.ts`、`src/core/events.ts`、`src/core/storyEvents.ts`、`src/core/flavorCopy.ts`、`src/core/marketEngine.ts`、`src/core/botPolicies.ts`、`src/core/stateMachine.ts`
- 平台層：`src/platform/storage.ts`
- 介面層：`src/ui/icons.ts`、`src/ui/newsTerminal.ts`、`src/ui/appController.ts`、`src/ui/views/SetupView.ts`、`src/ui/views/MainGameView.ts`、`src/ui/views/TradeModal.ts`、`src/ui/views/OverlayModals.ts`、`src/ui/views/SummaryView.ts`、`src/ui/styles/layout.css`、`vite.config.ts`
- 測試套件：`tests/sim/sim-market.test.ts`、`tests/sim/sim-bots.test.ts`、`tests/unit/fsm-and-storage.test.ts`、`tests/unit/flavor-copy.test.ts`、`tests/unit/quick-game.test.ts`、`tests/unit/story-chain.test.ts`

本輪視覺改版新增或更新的檔案：
- 素材與離線設定：`public/art/`（17 張 WebP 插畫與 2 個 PNG 圖示）、`public/icon.svg`、`index.html`、`vite.config.ts`。
- 介面：`src/main.ts`、`src/ui/styles/tokens.css`、`src/ui/styles/newsroom.css`、`src/ui/icons.ts`、`src/ui/chartSvg.ts`、`src/ui/newsTerminal.ts`、`src/ui/appController.ts`、`src/ui/views/` 內五個畫面模組。

## 刻意未修改 (Do Not Do / Deliberately Omitted)
- **第三階段**：雙軌因果骨架組合生成器留待第二階段試玩後啟動。
- **首版禁項維持不變**：秘密功能卡與偷看遮罩、額外無依據市場雜訊層、真人連線與金流。
- 本輪素材與交接尚未提交，現有 `main` 基準已在 `origin/main` 的本機追蹤參照。

## 尚未完成 (Remaining Work)
- **P1（實體 iPad 實機簽核）**：
  - 於實體 iPadOS Safari 與「加入主畫面 Standalone」模式開啟 `https://lianghao02.github.io/kid-stock-monopoly/` 實機驗證：首次點擊解鎖音效、背景音樂 38.4 秒無縫循環與切換背景／回到前景喚醒、飛航模式滑掉重開離線播放。
- **P2 (重要/待使用者確認)**：
  - 使用者於本機或線上版體感試玩 5 天快局、兩日事件鏈、手動翻頁與俏皮話 1,500ms 節奏。
- **P3（第三階段）**：
  - 親子試玩後，先以 3 個受約束的因果骨架驗證可讀性與防撞梗，再評估擴至 6～10 個。一般頭條的手寫 40% 與組合 60% 是待模擬校準的目標。存當日完整事件快照，配方 ID 供追溯。

## 驗證結果 (Validation)
### AGY＋Codex 合流總驗收（48 則新聞＋12 則插播＋雙層語音＋12 組小劇場＋7 組微動畫）
- `npm run typecheck`：**PASS（0 錯誤）**。
- `npm test`：**9 檔 42 / 42 PASS**（新增 `tests/unit/voice-and-scenes.test.ts` 3/3 PASS，驗證 66 則全事件場景映射、12 組 SVG 渲染、四主播語音設定、預錄路徑與 `voiceMuted` 獨立持久化；Gate A/B/C 與既有單元全綠）。
- `npm run build`：**PASS**，PWA 預快取 **59 entries（`1757.40 KiB`）**（含 `animations.css`，CSS gzip `12.99 kB`）。
- Playwright `1024×680` 總驗收：開局頁（新增 `btn-toggle-voice` 獨立持久化）、開盤快報（動態小劇場 `160×89` SVG＋`btn-replay-voice` `125×48px`）、交易室、規則選單（新增 `btn-rules-voice`）、盤中快訊彈窗全數 `overflowX = 0`、`overflowY = 0`、`clipped = []`、`smallButtons = []`、`0 console error`、`0 page error`；`prefers-reduced-motion: reduce` 模擬下確認 `animationName = 'none'`。

### 48 則主新聞＋12 則獨立盤中突發插播驗證（最新）
- `npm run typecheck`：**PASS（0 錯誤）**。
- `npm test`：**8 檔 39 / 39 PASS**（耗時 `14.76s`）：
  - **Gate A（`tests/sim/sim-market.test.ts`，4/4 PASS）**：驗證 48 則主新聞六大分類各 8 則、`BULL/NEUTRAL/BEAR` 各 16 則、144 條分支、12 則獨立盤中突發插播全部零 14 個大人金融黑話、5 檔股票早盤三氣象皆 ≥ 6 次、新版 v4 插播實測觸發率落於 `[15%, 30%]` 且舊 v3 遷移局 `0%`、500 局 5 天與 1,000 局 10 天模擬全過。
  - **Gate B（`tests/sim/sim-bots.test.ts`，4/4 PASS）**：400 局隨機多空三策略風險分層清晰、300 局連續偏空、5 天快局含續篇、偏多與第 6 天多轉空及讀新聞 A/B 價值全數通過。
  - **故事鏈／主播／FSM／素材單元（31/31 PASS）**：四主播精準均分 48 則（各 12 則）、兩日事件鏈觸發與重載零漂移、`usedEventIds` 與模擬器 100% 同步。
- `npm run build`：**PASS**，PWA 預快取 **59 entries（`1727.01 KiB`）**。

### iPad 字級、可用現金與方案 A 人物區改版驗證（前輪）
- `npm run typecheck`：**PASS（0 錯誤）**；`npm test`：**8 檔 39 / 39 PASS**；`npm run build`：**PASS**（PWA 預快取 **59 entries / 1692.58 KiB**）。
- Playwright `1024×680` 全面實測：開局頁、開盤快報（標題 `24.5px`／正文 `19.4px`）、交易室正常與低現金（新聞標題 `21.4px`／正文 `19.4px`／氣象標籤 `15px`／頂部現金 `29.9px`／主角直掛現金 `20px`／3 顆對手圓頭像）、交易彈窗、規則選單、電腦回合（不洩露現金、橫向泡泡零遮擋）、生活消費小卡、收盤結算與結算頁全數 `overflowX = 0`、`overflowY = 0`、`clipped = []`、所有按鈕 `≥ 48×48px`、`0 console error`、`0 page error`。

### 30 項素材整合與音訊實測（前輪）
- `npm run typecheck`：**PASS（0 錯誤）**。
- `npm test`：**8 檔 39 / 39 PASS**（含新增 `tests/unit/media-assets.test.ts` 3/3 PASS，驗證全部 17 張 WebP 與 13 支 MP3 相對路徑、檔案存在、獨立開關持久化與無 AudioContext 容錯；Gate A/B/C 與既有關鍵單元全綠）。
- `npm run build`：**PASS**，PWA 預快取 **59 entries（`1689.96 KiB`）**；實測 `dist/sw.js` 收錄 13 支 MP3 與 34 張 WebP（30 個新素材缺漏 `0` 筆），JS bundle 寫死絕對根路徑 `/art/` 或 `/audio/` 命中 `0` 筆，`dist/registerSW.js` 使用 `./sw.js` 與 `scope: './'`。
- Playwright `1024×680` 完整整合實測（對接 `http://127.0.0.1:4183/` 最新建置產物）：
  - **版面與插圖**：開局頁、開盤快報（`news-corporate.webp`）、交易室正常現金（`piggy-bank.webp`，5 卡上三下二置中）、交易室低現金 `$0`（自動切換 `piggy-low.webp`）、規則選單、生活消費小卡（`life-skate.webp`）、收盤撲滿利息（`piggy-bank.webp`）、結算頁（快樂貼紙 `badge-happy.webp`）全數達成 `overflowX = 0`、`overflowY = 0`、`brokenImgs = []`、`clipped = []`、`smallButtons = []`（全按鈕 `≥ 48×48px`）。
  - **獨立開關與持久化**：切換背景音樂為關閉時 `localStorage` 寫入 `bgmMuted: true, muted: false`，重載後維持關閉；反向靜音音效時寫入 `muted: true, bgmMuted: false`，兩者完全獨立且於三處介面同步。
  - **音訊真實解碼與備援**：全部 30 個新素材在線 fetch 30/30 回傳 200；13 支 MP3 全數通過瀏覽器 `AudioContext.decodeAudioData` 真實解碼（`bgm-newsroom.mp3` 實測 `38.4s`）；模擬 `sfx-click.mp3` 回傳 HTTP 500 觸發合成音備援時 `0 pageerror`。
  - **GitHub Pages 子路徑與離線冷啟動**：於模擬子路徑 `/kid-stock-monopoly/` 下全部 30 個相對路徑素材 30/30 解析於 `/kid-stock-monopoly/` 內且零根路徑逸出；Service Worker 就緒後切換 `offline` 重載頁面，冷啟動正常且全部 30 個素材透過 SW 快取讀取 30/30 成功。

### 素材驗證（前輪 Codex 產出）

- 檢查全部 17 張 WebP 的內容、尺寸與大小，並製作整組預覽。FFprobe 逐支確認 13 個 MP3 的格式、取樣率、聲道與位元率，再用 FFmpeg 解碼檢查起音、音量與循環接點。本輪未執行遊戲端測試，前輪紀錄如下。

### 理財鐵三角＋拆股＋SW 自動更新驗證
- `npm run typecheck`：**PASS（0 錯誤）**。
- `npm test`：**7 檔 36 / 36 PASS**（新增 `tests/unit/wealth-features.test.ts` 4/4 PASS，既有 Gate A 4/4、Gate B 4/4、FSM/Storage 10/10、Story Chain 4/4、Flavor Copy 7/7、Quick Game 3/3 全綠）。
- `npm run build`：**PASS**，PWA 預快取 29 項資產共 `814.15 KiB`（`dist/assets/index-C2d2K7m0.css`、`dist/assets/index-9EbnPXdE.js`）。
- Playwright `1024×680` 實測（對接 `http://127.0.0.1:4183/` 最新產物）：
  - 交易室上三下二公司卡（`MILK / SOLAR / SHIP` 上排、`ROBO / ROCKET` 下排置中）5/5 點卡買賣零捲動、零裁切。
  - 第 3 天想要卡、第 4 天發股息＋撲滿存錢利息、第 7 天需要卡（預備金考驗）、第 10 天結算頁（快樂貼紙＋預備金標籤＋撲滿息）：全數 `pageOverflowY = 0`、`clippedContainers = []`、`smallButtons = []`、14 個禁用金融黑話命中 `0` 筆、`0 console error`、`0 page error`。

### 立體遊戲桌

- 主畫面改用固定 3＋2 公司卡與同桌角色列。角色列顯示本局實際參加的席次，換人標示、漫畫泡泡和原 1,000／1,500 ms 電腦停頓共用原回合資料。名次照例在結算公布。
- 現金欄使用 SVG 撲滿，開盤、盤中、收盤換桌面色調。動物電視台保留最新報導、今天已播標題與重看按鈕。今日小走勢與平均買價在原交易視窗。
- 公司卡區分今日累計漲跌與這一拍浮字。確認播報後只提示變動最大的一家，完成下單顯示實際買賣張數。同一張卡上的價格、漲跌、浮字與持股各有位置。
- 異動範圍為 `src/ui/` 的畫面、SVG、樣式及短暫回饋。5／10 天、三組事件鏈、股息、計分、引擎與 v4 存檔沿用原規則。撲滿利息、生活小卡、公司成績單和股票分割仍屬另輪玩法提案。
- 型別檢查、全 32 項測試（含 Gate A／B）與 PWA 建置通過。桌面 Chromium 151 驗證舊 v3 從第 4 天盤中離線遷移到第 10 天終局，股價、亂數、交易與排名逐項吻合。

- Chromium 151 最終驗證 23 組畫面與操作，包含 1024×680 與 1024×768 的 3＋2 卡、四個六字隊名、最長開盤報導、兩側泡泡、重看新聞、成交、離線續篇、股息與結算。可點區至少 48×48 CSS px，受測畫面零捲動及裁切。1024×680 實測新聞正文 17 px、現金與股價約 28 px。另通過滿持股與價格邊界的牌面測試及減少動態效果檢查。

### 配色與賽後閱讀

- 交易室與視窗改用墨藍、暖紙色、霧藍灰及麥芽黃。台股紅漲綠跌保留於行情、走勢與資產增減，股價變化另標「漲／跌／沒變」並搭配箭頭，買賣步進按鈕採霧藍或中性紙色。PWA 與主畫面圖示同步換色。
- 結算「賽後聊聊」移至成績單標題下方。兩題附大字，四張排名卡以內容高度排版，數值使用 17 px。虧損情境提問聚焦新聞、手上還有的錢與下一次選擇。保留四項結算數據與排名。
- Chromium 在 1024×680 實測「賽後聊聊」標題 23.8 px，題目 19.04 px、行高 27.8 px；1920×930 實測為 28 px 與 23 px。漲、跌、沒變標籤文字與各自底色的對比分別為 6.63:1、6.90:1、6.76:1。
- 配色檢查參考 SIFMA 的藍色導覽與白底行情、Stockpile 的箭頭與數字提示，以及 W3C 對顏色訊號的規範。瀏覽器實測涵蓋四真人離線快局及真人對三位電腦的獲利與虧損結算。

### 視覺改版驗證

- `npm run typecheck`、`npm test`（6 檔 32 項，含 Gate A／B）與 `npm run build` 通過。PWA 預快取 29 項，共 805.65 KiB，包含全部 19 個 `art/` 素材。CSS gzip 9.21 kB，JS gzip 54.01 kB。
- Chromium 151 Playwright 於 1024×680 與 1024×768 檢查 17 組畫面。包含開局、說明、開盤、交易、電腦、盤中、收盤、股息、續篇、續玩與結算。無捲動、容器或按鈕裁切，可見按鈕觸控目標至少 48×48 CSS px。主要規則與新聞正文 17 px，新聞彈窗標題約 22.8 px，新聞內文字行高 25.5 px。
- 實際買進、電腦回合與四真人快局通過。續篇、股息與 5 天結算離線可用。舊 v3 殘局離線遷移並續玩到第 10 天，亂數、股價、交易、排名與存留基準逐項相同。受測畫面禁用金融黑話、console error、page error 均為 0。

### 第二階段 Step 2／3 驗證
- `npm run typecheck`、`npm test`（6 檔 **32／32**）、`npm run test:sim`（2 檔 **8／8**）、`npm run build` 全通過。PWA 預快取 8 項資產，共 215.13 KiB，JS gzip 55.58 kB。
- Gate A 模擬 500 局 5 天與 1,000 局 10 天，整數跳價、碰界、星級波動與同種子重現性通過。Gate B 保留原對照，另以 5 天偏多、偏空各 200 局驗證留現金與看公開新聞的策略差異。
- 六種故事結局皆可抽到，快局第 4 天與雙週局第 9 天可開鏈，最後一天不開。驗證前一日只公開線索、同種子與狀態機一致、待續存檔及已揭曉頭條重載均無重抽。額外各抽 600 局觀察，5 天有 72 局出現續篇，10 天有 161 局。
- Chromium 151 Playwright 實測：PWA 預快取後，舊 v3 從第 4 天盤中離線遷移並玩到第 10 天，與 v3 基準的亂數、股價、交易、排名一致。新快局在第 3 天離線重載，第 3 天只發一次股息，第 5 天結算，再玩一局仍為快局。另有八組沿用舊規則的 10 天回放與 v3 基準一致。
- Playwright 四位真人長名稱案例：第 2 天先播停航線索，離線重載後第 3 天開盤才揭曉。再重載仍保留同一頭條與亂數狀態。1024×680 下續篇與股息同日、結算均零捲動且無內容或按鈕裁切。1024×768 亦檢查開局與快局開盤。實測頁面的 14 個禁詞命中皆為 0，console error 與 page error 皆為 0。

### 第一階段與 Step 1 歷史驗證
- `npm run typecheck`（`tsc --noEmit`）：**PASS（0 錯誤）**。
- `npm run build`（`tsc --noEmit && vite build`）：**PASS**，`dist/` 產出 `sw.js`、`manifest.webmanifest`、預快取全部 8 項資產共 `207.13 KiB`（JS gzip `52.90 kB`）。
- `npm test`（`vitest run`）：**4 檔 23 / 23 PASS**（耗時 `11.52s`）：
  - **Gate A (`tests/sim/sim-market.test.ts`，3/3 PASS)**：24 則事件（6 分類 × 4 則、`BULL/NEUTRAL/BEAR` 各 8 則）、單拍 1,000 次 ☀️ 利多平盤／下跌符合 `[10%, 15%]`、星級波動倍率 `≥ 1.8×`、1,000 局 30 拍終值波動 `★★★/★☆☆ ≥ 1.5×`、撞牆率受控且同 seed 位元一致。
  - **Gate B (`tests/sim/sim-bots.test.ts`，3/3 PASS)**：多空四情境（隨機多空 400 局、連續偏空 300 局、連續偏多、第 6 天由多轉空）含四組基準與讀新聞 A/B 全部通過（且與 Step 1 前同種子 0 漂移）。
  - **Gate C 單元 (`tests/unit/fsm-and-storage.test.ts`，10/10 PASS)**：涵蓋第 4/8 天簡化除息總資產守恆、`$30` 下限保護、平均買價同步扣減、零虛假回撤、非法操作零副作用與 `schemaVersion: 3` 存檔校驗及舊版隔離。
  - **Step 1 動態文案單元 (`tests/unit/flavor-copy.test.ts`，7/7 PASS)**：四位主播均分 24 則且頭像 SVG 獨立、13% 好消息跌與平盤分開表達、`$30` 地板僅首次跌落驚嘆、收盤六類走勢＋發股息前夕優先、口癖冷卻 ≥ 2 天、30 局含最長名全部符合字數上限與額度、同種子 `rng.calls` 零漂移、舊 v3 存檔原樣驗 checksum 後補預設值。
- **Gate C ＋ Step 1 Playwright E2E（`vite preview` + Playwright MCP）**：**PASS（0 console error / 0 page error）**：
  - `1024×768` 與 `1024×680`（Safari 工具列）橫跨全部視口 `scrollOverflowY = 0`、`scrollOverflowX = 0`、所有按鈕 `≥ 48×48px`。
  - **Step 1 深度防 `overflow: hidden` 內部裁切實測（`1024×680`）**：針對開盤、電腦俏皮話、AUTO 模式盤中、第 4 天收盤＋發股息同場，驗證 `.modal-panel`、`.modal-body`、`.terminal-status-bar` 與所有按鈕全數 `clippedContainers: []`、`clippedButtons: []`；重載續玩文案完全維持同一句；`botDurationsSeen: [1000, 1500]`；全頁 14 個禁用金融術語命中 `0` 筆。
  - **直向與離線驗證**：`768×1024` 正確顯示橫向提示遮罩；Service Worker 就緒後於第 5 天斷網重載，成功續玩至第 10 天結算頁。

### 尚未驗證項目
- 實體 iPadOS 硬體之 Safari Standalone 模式、飛航模式重開與親子現場實際朗讀體感（含確認 `1,500ms` 俏皮話時長是否剛好）。

### 已知風險 (Known Risks)
- **實體 iPad 尚未實測**：目前雙視口與離線重載皆於桌面 Chromium Playwright 驗證，仍需實機確認 Safari Safe Area 與音效行為。
- **專案資料夾名稱**：資料夾仍名 `kid-stock-monopoly`，不影響運作，是否改名由使用者決定。

## Git 狀態
- Remote：`origin` 指向 `lianghao02/kid-stock-monopoly`。
- Branch：`main`（本輪 30 項素材與整合程式已提交並推送至 `origin/main`）。

## 下一步建議動作

1. 於實體 iPad Safari 與主畫面 Standalone 模式實機簽核首次點擊解鎖、背景音樂 38.4 秒循環、前背景切換喚醒與離線播放。
2. 視親子試玩回饋，再決定是否啟動第三階段因果骨架。

## 發布狀態 (Release Status)

30 項素材已完成遊戲內整合、39/39 自動化測試與桌面 Chromium `1024×680`／子路徑／離線驗證，並已推送至 `origin/main` 觸發 GitHub Pages 自動部署；待使用者於實體 iPad 完成實機簽核。
