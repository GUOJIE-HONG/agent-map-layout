# Agent Map

Herdr 的原生球形工作區圖譜。從 layout 選單選取 **Agent Map** 即可開啟，選回原來的 layout 即可離開。每顆球代表一個 space，實線只連接同一個 space 內有直接委派關係的任務。滑鼠停在名稱上可查看完整標題、程式、狀態與 terminal 地址。

## 進入與返回 session

點選節點或名稱即可接續該 agent 的原生終端機。左上角「返回圖譜」會回到它所屬的工作區，保留原本的角度與選取位置。可在 Settings → Look 開啟「降低動態效果」，略過進出轉場。

Herdr 0.1.21 的 `{ "agent": "focused" }` 區塊在目標結束時會自動改選其他 agent。為了避免輸入送錯，Agent Map 會先核對連線、完整 terminal 地址和 agent 身分，再用 Herdr 內嵌的滿版 dialog 顯示固定地址的 terminal 區塊，並以 `agent.focus` 同步選取。沒有獨立 pane 的子任務也能直接接收輸入。目標失效時會提示並收回圖譜，不會另開 shell。

## 剩餘額度

圖譜和 session 右上角共用 Codex、Claude 的帳號額度。將滑鼠停在帳號上，可查看完整名稱、各週期的餘額與本機時間的重置時刻。低於 20% 時會顯示琥珀色。超過三個帳號時，可在額度區上下捲動。

Agent Map 每分鐘讀取既有 Herdr 用量整合的本機快取。macOS 位於 `~/Library/Caches/herdr-sessions/usage.json`，Windows 預設為 `~/AppData/Local/herdr-sessions/usage.json`。只顯示來源提供的帳號和週期，沒讀值會標示「無資料」。來源要求登入時會隱藏舊值。上次成功讀取超過 10 分鐘、週期已過重置時間，或更新失敗時，仍可看到標示「已過期」的上次餘額。

切離 Dragonball 後，原本的用量整合可能暫停更新。需要新讀值時，可切回原本的 Dragonball layout，等 `dbz-status` 完成下一輪更新，再回到 Agent Map。Agent Map 不會啟動帳號服務、變更登入或另存用量。

## 短通知

開啟圖譜後，任何工作區的任務新進入「需要處理」時，右上角會顯示約五秒的通知。多項提醒依序出現，游標停留或鍵盤焦點在通知內時會暫停倒數。點「開啟 session」可前往原任務，按 × 或等待通知消失都會保留節點狀態。任務完成時只更新節點。

只有 Agent Map 會取代 Herdr 的任務提醒，原生音效仍依 Herdr 設定播放。其他通知保留操作與完整文字提示。主動把鍵盤焦點移入通知再關閉時，Herdr 0.1.21 需要重新附掛同一個 terminal 檢視才能恢復輸入，捲動位置可能改變。

## 安裝

已在 macOS 27.3.1、Herdr App 0.1.21、hc 0.1.23 驗證。先安裝 Herdr App，另需 Node.js 22.7 以上執行安裝與測試。執行中的圖譜只使用 Herdr 內建的 JavaScript 與 GPUI Kit。

在專案根目錄執行下列指令。若 Herdr 使用自訂設定目錄，將參數換成對應路徑。

```sh
node install.mjs "$HOME/.config/herdr-app"
```

安裝程式只新增 `mods/agent-map/`、`layouts/agent-map.json` 和 `layouts/agent-map.svg`。任一目標存在就停止，請先備份並移開舊版再安裝。原本的 layout、快捷鍵和 mod 都會保留，安裝後由你選擇何時切換。

## 開發驗證

```sh
node --test
herdr-app check "$PWD/mods/agent-map"
```

可用 `node install.mjs "$(mktemp -d)"` 試裝到空目錄。Herdr App 的設定目錄由 `HERDR_APP_HOME` 指定，單改這個路徑仍可能連到目前的 herdr-core。請在獨立測試環境驗證操作。

背景字流與球面光影使用隨附的 PNG，開發時可在 macOS 以 `swift tools/Textures.swift` 重新產生。拖曳時，GPUI 會依目前視角重新投影球面字流和分支，並根據工作區即時繪製節點、狀態、標籤與連線。
