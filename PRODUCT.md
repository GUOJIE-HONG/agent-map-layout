# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

目標是在不同桌面作業系統的 Herdr App 內使用同一套自訂 layout。用 Herdr 的 layout JSON 定義配置，互動圖譜由 JavaScript mod 透過 Herdr 內建的 GPUI Kit 繪製。這裡的 `adaptive` 指桌面環境，實際支援的作業系統與版本待定。

## Users

這是給專案作者自己用的工具。當多個 workspace 同時開著、各自有 coding agent 在工作時，使用者想找出某個 session，切回去接續工作。

## Product Purpose

把多個 workspace 裡的 coding agent 整合成一張可操作的知識圖譜索引。使用者能從圖上看出哪個 agent 啟動了哪些 sub-agent，點一下目標節點就回到對應的 session，無須先記得它在哪個 workspace 或 tab。

## Positioning

使用者可以沿著任務的委派關係找回工作。例如，某個 agent 啟動了兩個 sub-agent，即使三者都屬於同一個 tab，圖上仍有三個可分別選取的節點，從父節點各連到一個子節點。選取其中一個子節點，就進入該 sub-agent 的 session。

## Operating Context

使用者在 Herdr App 裡開啟這個 layout，從跨 workspace 的圖譜找到目標 agent，再切回原本的 session。本文的 workspace 對應 Herdr 的 `space`。一個 space 可以有多個 tab，一個 tab 也可能有多個 agent。

## Capabilities and Constraints

- 每個 coding agent session 各有一個節點，包含 Herdr 能辨識的 sub-agent。一般 shell、tab 和 workspace 本身不算 agent session。
- 連線代表 Herdr 記錄的直接父子關係。不同 workspace 的獨立 agent 可以各自成為根節點，無須為了把圖連在一起推測關係。
- 點選節點要切到該 agent 已有的 session。即使同一個 tab 裡有多個 agent，也要能精確選到目標。
- 若某個工具在內部啟動 sub-agent，卻沒有向 Herdr 暴露可辨識的 session 或父子關係，圖譜能呈現的資訊就會受限。
- 尚未決定是否收錄已結束的 session，以及第一版是否需要 Herdr 以外的資料來源。

## Evidence on Hand

[Herdr 官方指南](https://herdr.dev/guide/)說明了如何查閱與安裝版本相符的文件。以下是本機 Herdr App 0.1.21 可供實作時查核的依據。

- `~/.config/herdr-app/AGENTS.md` 說明 space、tab、agent 和 sub-agent 的關係，以及原生 mod 的執行環境。
- `~/.config/herdr-app/herdr.d.ts` 定義 `agents()`、`terminals()` 和 `agent.focus`。後者支援直接指定 sub-agent 的 terminal。
- `~/.config/herdr-app/mods/agents/main.js` 示範如何用 terminal 的 `parent` 辨認子節點。其他桌面環境應以當地安裝版本提供的文件為準。

## Product Principles

1. **從工作找回 session。** 即使忘了 workspace 或 tab 的位置，也能從圖譜找到目標。
2. **保留每個 agent 的身分。** 共用 tab 的 agent 仍能個別選取，父節點不能代替子節點。
3. **讓連線有明確含義。** 每條線都能追溯到實際的父子關係，缺少依據時保留獨立節點。
4. **直接接續原本的工作。** 選取節點就回到對應 session，沿用它目前的工作狀態。
