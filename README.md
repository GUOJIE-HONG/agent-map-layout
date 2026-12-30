# Agent Map

Herdr 的原生球形工作區圖譜。從 layout 選單選取 **Agent Map** 即可開啟，選回原來的 layout 即可離開。每顆球代表一個工作區，球心並列主代理，子代理沿分支展開。滑鼠停在名稱上可查看完整標題、程式、狀態和已知的終端機地址。

點左上角的圖示或「Agent Map」字樣，就能開啟沿用圖譜配色的 Herdr 原生設定。按 Esc 可關閉設定。

## 建立工作區與接回 Terminal

點頂列工作區切換鈕旁的「＋」，選擇本機專案資料夾，再點 **Codex**、**Claude Code** 或 **Terminal**。選好工具後才會建立工作區，並直接開啟滿版終端機。選擇前可隨時取消。

球體下方的「＋ 新增 Agent」會在同一工作區另開主代理。「Terminal（數量）」列出這個工作區的普通終端機，可依地址接回原本的 shell，或按「＋ 新增 Terminal」另開一個。普通終端機不計入代理數量。從 shell 啟動 Codex 或 Claude Code 後，Herdr 辨識到的代理會出現在圖上。

從 Terminal 清單進入，退出代理後會留在原本的 shell。從代理節點進入，代理退出就會回到圖譜。關閉終端機時，兩種入口都會回圖並保留視角與仍有效的選取。

新增功能需要 Herdr App 能從 PATH 執行隨附的 `herdr-app` 指令。圖譜使用 Herdr 偵測到的工具啟動參數，並用 `herdr-app do` 回傳的工作區、tab 和終端機地址確認新目標。若工具未安裝，請先完成 CLI 安裝。若已建立但無法確認目標，請先回圖譜檢查，避免重複開啟。

## 追蹤內部子代理

[啟用本機追蹤](docs/tracking.md)後，Codex CLI 和 Claude Code 在同一終端機中派出的子代理也能各自顯示。主代理派出五個可辨識的子代理時，頂列顯示六個代理。搜尋、讀檔和執行指令等工具活動不增加數量。

實線表示已確認的直接委派。虛線表示已知所屬的主代理，直接委派者尚待確認。只能確認工作區時，子代理獨立顯示。任務名稱由工具提供，缺少名稱時以角色和編號區分，例如「Explore #3」。

## 進入與返回 session

有獨立終端機的代理，點選節點或名稱即可接續原生終端機。內部子代理共用的終端機僅用於辨認來源，點選時不會把輸入轉給主代理。左上角「返回圖譜」會回到它所屬的工作區，保留原本的角度與選取位置。可在 Settings → Look 開啟「降低動態效果」，略過進出轉場。

Herdr 0.1.21 的 `{ "agent": "focused" }` 區塊在目標結束時會自動改選其他 agent。為了避免輸入送錯，Agent Map 會先核對連線、完整 terminal 地址和 agent 身分，再用 Herdr 內嵌的滿版 dialog 顯示固定地址的 terminal 區塊，並以 `agent.focus` 同步選取。沒有獨立 pane 的子任務也能直接接收輸入。目標失效時會提示並收回圖譜，不會另開 shell。

## 剩餘額度

圖譜和 session 右上角共用 Codex、Claude 的帳號額度。將滑鼠停在帳號上，可查看完整名稱、各週期的餘額與本機時間的重置時刻。低於 20% 時會顯示琥珀色。超過三個帳號時，可在額度區上下捲動。

在 macOS 開啟 Agent Map 時，會先顯示本機快取。若 Herdr 設定目錄已有 `mods/dbz-status/usage.py`，圖譜或 session 可見時會透過 `/usr/bin/python3` 執行這支程式，使用已登入的服務查詢用量。沒有快取就立即查詢，之後每 5 分鐘更新一次。已有近期快取時會等滿 5 分鐘，進出 session 共用同一輪更新。切換到其他 layout 或隱藏視窗後，Agent Map 會暫停發出新查詢。

Agent Map 每分鐘檢查一次既有快取，macOS 位於 `~/Library/Caches/herdr-sessions/usage.json`，Windows 預設為 `~/AppData/Local/herdr-sessions/usage.json`。未安裝用量程式或使用其他平台時只讀快取。Agent Map 不變更登入設定，也不另外儲存用量。

只顯示來源提供的帳號和週期。更新失敗、上次成功讀取超過 10 分鐘或週期已過重置時間時，保留上次餘額並標示「已過期」。需重新登入時隱藏該帳號的舊值，沒有讀值時顯示「無資料」。

## 短通知

開啟圖譜後，任何工作區的任務新進入「需要處理」時，右上角會顯示約五秒的通知。多項提醒依序出現，游標停留或鍵盤焦點在通知內時會暫停倒數。點「開啟 session」可前往原任務，按 × 或等待通知消失都會保留節點狀態。任務完成時只更新節點。

只有 Agent Map 會取代 Herdr 的任務提醒，原生音效仍依 Herdr 設定播放。其他通知保留操作與完整文字提示。主動把鍵盤焦點移入通知再關閉時，Herdr 0.1.21 需要重新附掛同一個 terminal 檢視才能恢復輸入，捲動位置可能改變。

## 安裝

已在 macOS 27.3.1、Herdr App 0.1.21、hc 0.1.23 驗證。先安裝 Herdr App，另需 Node.js 22.7 以上執行安裝與測試。圖譜使用 Herdr 內建的 JavaScript 與 GPUI Kit。安裝程式不會安裝或改動用量程式。

在專案根目錄執行下列指令。若 Herdr 使用自訂設定目錄，將參數換成對應路徑。

```sh
node install.mjs "$HOME/.config/herdr-app"
```

安裝程式只新增 `mods/agent-map/`、`layouts/agent-map.json` 和 `layouts/agent-map.svg`。任一目標存在就停止，請先備份並移開舊版再安裝。原本的 layout、快捷鍵和 mod 都會保留，安裝後由你選擇何時切換。

如需在其他 layout 中接收 Codex CLI 和 Claude Code 的內部活動，安裝完成後可[分別啟用或移除本機追蹤](docs/tracking.md)。預設不修改兩套工具的 hooks。

## 開發驗證

```sh
node --test
herdr-app check "$PWD/mods/agent-map"
```

用量測試只使用示例資料和模擬的用量程式。`herdr-app check` 會略過用量讀取與查詢。可用 `node install.mjs "$(mktemp -d)"` 試裝到空目錄。Herdr App 的設定目錄由 `HERDR_APP_HOME` 指定，單改這個路徑仍可能連到目前的 herdr-core。請在獨立測試環境驗證操作。

背景字流與球面光影使用隨附的 PNG，開發時可在 macOS 以 `swift tools/Textures.swift` 重新產生。拖曳時，GPUI 會依目前視角重新投影球面字流和分支，並根據工作區即時繪製節點、狀態、標籤與連線。
