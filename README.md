# Agent Map

Herdr 的原生球形工作區圖譜。從 layout 選單選取 **Agent Map** 即可開啟，選回原來的 layout 即可離開。每顆球代表一個 space，實線只連接同一個 space 內有直接委派關係的任務。滑鼠停在名稱上可查看完整標題、程式、狀態與 terminal 地址。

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

球殼與背景是預先繪製的字流紋理。已附上 PNG，開發時可在 macOS 以 `swift tools/Textures.swift` 重新產生。節點、狀態、標籤與連線由 GPUI 根據現有工作區即時繪製。
