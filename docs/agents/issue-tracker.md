# Issue tracker

本專案使用 GitHub Issues。用 `gh` 讀寫 issue 和規格。每次工作階段首次建立 issue 前，先用 `gh repo view --json nameWithOwner` 確認目標為 `GUOJIE-HONG/agent-map-layout`。若不符，先向使用者確認。

## 常用操作

- 發布規格或 ticket 用 `gh issue create --title "標題" --body-file -`，從標準輸入提供內文。
- 讀取 ticket 用 `gh issue view <n> --json number,title,body,labels,comments`。列出待辦用 `gh issue list --state open --json number,title,body,labels,comments`，需要時加 `--label`。
- 留言用 `gh issue comment <n> --body "說明"`。調整標籤用 `gh issue edit <n>` 搭配 `--add-label` 或 `--remove-label`。結案前先留言說明，再用 `gh issue close <n>`。
- 建立子任務時加 `--parent <parent>`，已有 issue 則用 `gh issue edit <parent> --add-sub-issue <child>`。若無法使用子任務，在子任務開頭寫 `Part of #<parent>`，並在父任務列出子任務。
- 建立依賴時加 `--blocked-by <n>`，或用 `gh issue edit <child> --add-blocked-by <n>`。以 `gh api 'repos/{owner}/{repo}/issues/<child>' --jq .issue_dependencies_summary.blocked_by` 查看未結案的阻擋項目數。若無法使用原生依賴，在內文開頭寫 `Blocked by: #<n>`。所有阻擋項目都結案後才能開始。

## Pull requests

**PRs as a request surface: no.**

外部 PR 預設不進入 triage。若改成 `yes`，用 `gh pr` 套用相同流程。單憑編號無法判斷類型時，先用 `gh pr view <n>` 確認。

## Wayfinder

用一張標記 `wayfinder:map` 的 issue 記錄 Notes、Decisions so far 和 Fog。每張子任務標記 `wayfinder:<type>`，類型為 `research`、`prototype`、`grilling` 或 `task`。

依 map 順序挑第一張尚未結案、無人認領且無阻擋的子任務。先用 `gh issue edit <n> --add-assignee @me` 認領。完成後留言、結案，再將摘要和連結補到 map 的 `## Decisions so far`。
