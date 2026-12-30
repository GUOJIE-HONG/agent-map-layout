# Agent Map 審查紀錄

審查範圍為 `70ee627` 至 `f8d2f1c`。下列修正來自 `7ef4645` 和 `ee2dbca`，[驗收紀錄](README.md)另列實測範圍。

## Standards

| 查核位置 | 原問題與處理結果 |
| --- | --- |
| 1 · [graph.js](../../mods/agent-map/graph.js) | 帶舊狀態的 shell 可能列入圖譜，違反 [PRODUCT.md 第 31 行](../../PRODUCT.md#capabilities-and-constraints)。現在只收錄仍存活、有狀態且非 shell 的 terminal。 |
| 2 · [main.js](../../mods/agent-map/main.js) | 計時刷新整窗與 Herdr 建議的原生動畫有差距。已合併重繪請求、剔除畫面外圖塊。GPUI 無法直接縮放投影路徑，仍在視窗可見且換頁未結束時逐次排程。 |
| 3 · [main.js](../../mods/agent-map/main.js) | 缺少 Herdr 的 `setAgentOrder`。現在依工作區與節點順序回報 terminal 地址。 |
| 4 · [navigation.js](../../mods/agent-map/navigation.js)、[usage-bar.js](../../mods/agent-map/usage-bar.js) | 模組內的導覽與用量資料可能跨視窗沿用。現由常駐頂列建立、關閉時釋放。各檢視仍共用有效期間的導覽參照，切換 layout 只保留最近查詢時間以免重複啟動。 |
| 5 · [chrome.js](../../mods/agent-map/chrome.js)、[labels.js](../../mods/agent-map/labels.js)、[alert-view.js](../../mods/agent-map/alert-view.js) | 固定色碼與主題不一致。共用色改讀 [layout](../../layouts/agent-map.json) 與 `theme()`，保留球面、狀態圖示與低額度提示的識別色。 |

以下三項屬於可維護性建議。

6. [gestures.js](../../mods/agent-map/gestures.js) 和 [session.js](../../mods/agent-map/session.js) 原本用不同條件判斷選取與開啟。兩者已共用 `selection` 和 `sameSession`。
7. `scroll` 同時處理方向、慣性與換頁。已將下一次手勢與慣性判斷拆到 `nextSwipe`。
8. [usage.js](../../mods/agent-map/usage.js) 的 `usageRows` 只供測試使用。已移除，測試直接走 `usageBatch` 與 `UsageFeed`。

## Spec

| 驗收條件 | 原問題與處理結果 |
| --- | --- |
| 1 · #4 第 18 行 | 同一地址與建立時間下，程式從 Codex 切到 Claude 再切回 Codex，舊通知可能開錯 session。[開啟前核對](../../mods/agent-map/session.js)已納入觀察到的身分變化，並補上[回歸測試](../../test/session.test.mjs)。若重啟完全發生在兩次觀察之間，且公開欄位相同，仍無法辨識。 |
| 2 · #3 第 17 行 | 先水平再轉垂直可能誤換頁。[手勢處理](../../mods/agent-map/gestures.js)在決定換頁前持續核對累積方向，轉為垂直即取消預覽。 |
| 3 · #2 第 15、21 行 | 舊 agent 清單可能保留已消失或退回 shell 的工作。[建圖](../../mods/agent-map/graph.js)改以現存 terminal 為準，保留可辨識的無 pane 子任務。 |
| 4 · #2 第 18 行、#6 第 17 行 | 寬 374 px 的通知在窄版遮住任務。[通知](../../mods/agent-map/alerts.js)在視窗寬度低於 950 px 時縮為最多 268 × 52 px，[標籤](../../mods/agent-map/labels.js)預留該區。以 480、600、720、1024、1440 px 檢查示例座標均未相交，未重測窄版實際點擊。 |

Standards 共 8 項，最重要的是 shell 誤列。Spec 共 4 項，最高風險是舊通知開錯 session。
