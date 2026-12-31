# 啟用本機代理追蹤

[English](tracking.md) | **繁體中文**

安裝 Agent Map 後，可為 Codex CLI 和 Claude Code 分別加入追蹤。這項功能在 macOS 驗證，使用 Node.js 22.7 以上、`/bin/ps` 和 Herdr 的 `hc`。請先確認在 Herdr 的普通終端機能執行 `hc --version`。兩套 CLI 可以擇一啟用。

在安裝 Agent Map 的電腦上執行以下指令。若使用自訂設定目錄，請將第一行改成實際安裝路徑。

```sh
tracker="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agent-map/tracking.mjs"
node "$tracker" enable codex
node "$tracker" enable claude
```

程式會在 `$CODEX_HOME/hooks.json`（預設 `~/.codex/hooks.json`）和 `$CLAUDE_CONFIG_DIR/settings.json`（預設 `~/.claude/settings.json`）的 hooks 清單加入自己的指令。既有指令會保留，JSON 會重新排版。若檔案有語法錯誤、不符合設定格式或是符號連結，會停止修改。更新 Node.js 或移動安裝目錄之前，先用原位置的指令移除追蹤，再從新位置啟用。

重新開啟 CLI。Codex 若要求審查，請在 `/hooks` 核對指向上述程式的指令並決定是否信任。追蹤程式不會替你授權。CLI 已在執行時，圖譜無法補回它先前的活動。未收到新事件時，仍可使用 Herdr 原有節點。

### Codex 須加上 `--no-daemon`

Codex 0.180.0 預設由共用的背景 daemon 執行工作階段和 hooks。daemon 不屬於任何一個終端機，它帶的終端機地址也只是當初啟動 daemon 的那一個。追蹤程式因此無法核對來源，會略過這些回報，圖譜上就看不到子代理。

從圖譜啟動的 Codex 使用 Herdr 偵測到的參數，已包含 `--no-daemon`。在 shell 自行啟動時請加上這個參數。

```sh
codex --no-daemon
```

## 如何判讀狀態點

游標移到頂列代理數量旁的圓點，可分別查看 Codex 和 Claude Code 的狀態。

| 圓點 | 意義 |
| --- | --- |
| 綠 | 兩套工具都有與本機執行中終端機相符的工作階段回報 |
| 黃 | 只啟用一套工具 |
| 紅 | 追蹤檔案損壞、無法讀取，或收集事件時發生錯誤 |
| 灰 | 都未啟用，或目前缺少可確認的工作階段 |

顏色表示目前能確認的追蹤資料。若沒有回報，請先檢查 CLI 是否載入了 hooks、Codex 是否以 `--no-daemon` 啟動、目前執行的 Node.js 路徑是否仍有效，以及是否在本機 Herdr 終端機中啟動。資料損壞時，可移除該工具的追蹤再啟用。

## 線條與退場

圖譜透過終端機、工具工作階段和子代理識別碼比對回報。名稱或資料夾相同的工作可以同時出現。若已知丙屬於甲的工作階段，先從甲到丙畫歸屬虛線。確認是乙直接委派丙後，改畫乙到丙的實線。跨工作區不連線。若工具沒有提供足夠的識別資訊，圖譜不會把另一個同名終端機當成子代理。

「回應結束」只表示這一輪停止回應。內部子代理會在原位等候 3 秒，期間沒有新活動才淡出。工具明確移除時直接淡出。開始淡出後，節點立即退出頂列計數且無法點選，連線和節點會在 1.5 秒內消失。等候或淡出時恢復活動，原節點就會重新亮起。

如果只是一段時間沒有事件，節點會保留。能獨立操作的 Herdr session 仍依 Herdr 回報的狀態與存活情況顯示。圖譜不會主動關閉工作或終端機。

## 本機資料與限制

切到其他 layout 或隱藏圖譜時，CLI 仍可透過 hook 更新 Herdr 設定目錄內的 `agent-map-tracking/codex.json` 或 `claude.json`。兩個檔案只保存辨識終端機、工作階段與代理所必要的資料，以及角色、工具提供的任務名稱、關係、活動類型、狀態和時間。程式不讀取對話紀錄，也不保存提示詞、原始指令、檔案內容或終端機輸出。

只追蹤能核對本機 Herdr 終端機地址、建立時間、前景程序與 CLI 身分的回報。遠端機器、外部終端機及 Codex Desktop 不在範圍內。無法確認執行者時，活動只能歸到工作區。若 CLI 未回報工具名稱或只回報 Bash，圖譜無法辨認每條指令的用途。

收到工作階段結束事件即清除該工作階段。退場完成的子代理不再提供給圖譜，下次同一工具回報時一併從檔案移除。異常退出若漏送結束事件，殘留資料無法匹配到已重啟的終端機，可透過以下指令清除。

## 移除

```sh
tracker="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agent-map/tracking.mjs"
node "$tracker" disable codex
node "$tracker" disable claude
```

每行只移除指定工具的追蹤指令和本機追蹤資料。保留原有的 hooks、其他設定與 Herdr 工作階段。
