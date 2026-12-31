# Agent Map

每個 Herdr 工作區都是一顆可以拖曳旋轉的綠色球體。主代理並排在球心，子代理沿著分支展開。看到驚嘆號時，點一下就能回到需要回覆的終端機，或查看共用終端機的子代理正在等什麼。

![Agent Map](preview.png)

[English](RECIPE.md) | **繁體中文**

## What you see

- 頂列高 76 px，底色 #020C07。寬視窗左側是 21 px 粗體的 Agent Map、代理數量與追蹤狀態點。中央是左右箭頭、23 px 粗體工作區名稱、頁碼和新增按鈕。右側列出 Codex 與 Claude 的剩餘額度，低於 20% 時轉為琥珀色。
- 圖譜填滿剩餘空間。底色 #000704，文字 #EDFFF3，強調色 #62FF99。數位雨透過半透明球面，球心的同心圓標出主代理。球體背面的節點縮小變暗，兩側露出相鄰工作區。節點旁顯示任務名稱和狀態，缺少名稱時用角色與編號區分。
- 實線連接直接委派者與子代理。只知道所屬主代理時畫虛線。只知道工作區時讓節點獨立顯示。底部放旋轉提示、新增 Agent、分頁指示、Terminal 數量與滑動提示。
- 介面文字預設為英文，可改選繁體中文。

## How it behaves

- 在球內拖曳旋轉，放開時避免誤觸節點。雙指左右滑、按左右方向鍵或點頂列箭頭可換工作區。停在名稱上查看完整標題、程式、狀態和已知地址。點左上角標題開啟設定，按 Esc 關閉。
- 執行中是亮綠球，等待處理是醒目的驚嘆號，已完成是青色勾，閒置是暗綠球。缺少狀態時寫「尚無狀態」。新進入需要處理時，在右上角排隊顯示約五秒的通知，滑鼠停留或鍵盤焦點在內時暫停。看不到的主代理完成時，同一佇列會顯示「已完成」，排在需要處理之後。子代理完成時只更新節點。
- 點有獨立終端機的節點開啟滿版 session，返回時保留球體角度。共用終端機的子代理先開右側詳情，確認歸屬後才能前往主代理。若目標失效，顯示提示並停止切換。
- 頂列加號先選資料夾，再選 Codex、Claude Code 或 Terminal。選取球體後，加號改為減號，列出將關閉的代理與終端機數量，確認後才關閉工作區。球下方可新增主代理、開啟普通終端機或接回既有 shell。
- 讀檔時光點向內聚，修改時向外散，搜尋時展開光圈，執行指令時短暫脈衝。背景數位雨持續落下，視窗看不見時暫停。降低動態效果時停住數位雨，略過光效與換頁轉場，保留拖轉和選取。內部子代理結束回應後等待 3 秒，沒有新活動再淡出 1.5 秒。明確移除時直接淡出。

## Built from

- 在 `layouts/agent-map.json` 建立不可調整分隔的直向 column，使用 ink 主題、隱藏原生標題列，指定 `agent-map` 處理 toast，加入兩個選項：`language` 可選 `en`（預設）或 `zh-TW`，`reduce_motion` 預設關閉。選單圖示用 `layouts/agent-map.svg`。第一個 block 是可拖動視窗的 76 px `map-bar`，傳入 `{ "part": "bar" }`，第二個是填滿空間的 `map`。
- 兩者共用 `mods/agent-map/main.js` 的 GPUI Kit View。用 `props()` 區分頂列、預設圖譜、`part: "workspace"` 對話框與通知。session 頂列帶 overlay。用 `theme()`、`settings()`、`layoutOptions()`、`window()` 取得顯示設定，透過 `nextCommand()` 接收導覽指令。
- 以 `spaces()`、`machines()`、`agents()`、`terminals()` 和 `focused()` 建圖，按代理身分去重，以 `setAgentOrder()` 同步順序。將節點投影到球面，依深度排列，保留各工作區視角。疊放 rain-0 至 rain-2 三層往下捲動的 PNG、sphere.png、12 張 strand 紋理和 core、working、blocked、done、idle 等 SVG。
- 介面文字都放在 `mods/agent-map/text.js`。每次 render 將 `layoutOptions().language` 傳給 `setLanguage()`，再由 `t()` 取得文字。保存的狀態只用 `ended`、`expired` 等代碼，不存翻譯後的文字，切換語言時才會全部立即更新。
- 用 `run()` 呼叫 `app.settings`、`space.select`、`space.close`、`agent.focus`。用 `openOverlay()` 和 `closeOverlay()` 管理對話框，session 綁定核對過的完整 terminal 地址。用 `pickFolder()`、`knownAgents()` 選目標，透過 `exec()` 執行 `herdr-app do`，從 `space.new` 或 `tab.new` 的回傳值確認目標。
- 用 `shared("layout")` 判斷目前的 layout，透過 `readTextFile()` 讀取追蹤資料與用量快取。macOS 若已有 `mods/dbz-status/usage.py`，可見時用 `/usr/bin/python3` 每五分鐘更新用量。未安裝時只讀快取。其他 mod 均非必要。

## Watch out

- 建立工作區需能從 PATH 找到 `herdr-app`。安裝與選用的本機追蹤需 Node.js 22.7 以上。追蹤另用 `hc` 和 `/bin/ps`，依[追蹤說明](docs/tracking.zh-TW.md)分別啟用 CLI hooks。Codex 0.180.0 從 shell 啟動時加上 `--no-daemon`。未收到事件時保留原生節點，勿依目錄或同名任務猜測委派關係。
- Herdr 0.1.21 的 focused agent 在目標退出時可能改選其他代理。開啟前核對連線、代理身分與終端機地址。從代理進入時，代理退出就回圖。從普通終端機進入則留在原 shell。
- 額度超過三個帳號可捲動，超過十分鐘未成功更新時標記過期。沒有讀值時顯示「無資料」。窄視窗縮小標題，在工作區切換區寬度不足 280 px 時隱藏頁碼。

## Done when

- 在 Settings → Look 切換語言後，頂列、圖譜、詳情和排隊中的通知立即改變，文字不因語言較長而截斷或重疊。
- 同一工作區有一個主代理、五個可辨識子代理和一個普通終端機時，頂列計數為六，讀檔不會增加數量。
- 拖轉後換區再返回，球體保留角度。點同名代理只接到選中的終端機，失效通知不會開啟其他代理。
- 共用終端機的子代理需要處理時，只提醒一次，點開顯示詳情。關閉通知後驚嘆號仍在。
- 關閉追蹤、缺少額度快取時，仍能切換工作區、接回原有終端機並返回圖譜。
