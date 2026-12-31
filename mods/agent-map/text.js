// Views read the layout's language option when they render. Keep codes in any
// stored state and translate them while drawing, so a switch applies at once.
const minutesOf = ms => Math.floor(ms / 60000)
const count = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

const chinese = {
  separator: '，',
  back: '返回圖譜',
  openSettings: '開啟 Herdr 設定',
  minimize: '最小化', maximize: '最大化', close: '關閉',
  previousSpace: '上一個工作區', nextSpace: '下一個工作區', noSpace: '沒有工作區',
  agentCount: n => n + ' 個 agent',
  dragShort: '拖曳旋轉', drag: '球內按住拖曳旋轉',
  swipeShort: '雙指橫滑換區', swipe: '雙指左右滑動換工作區',
  addAgent: '＋ 新增 Agent', addAgentHint: '在目前工作區啟動主代理',
  terminalCount: n => 'Terminal（' + n + '）',
  noAgents: '這個工作區沒有可用的 agent', noAgentsHint: '從下方新增 Agent，或開啟 Terminal',
  noSpaces: '目前沒有工作區，點頂列的「＋」選擇專案資料夾',

  'tracking.ok': '追蹤正常', 'tracking.disabled': '未啟用',
  'tracking.error': '追蹤異常', 'tracking.unknown': '尚未取得資料',

  'status.working': '執行中', 'status.blocked': '需要處理', 'status.done': '已完成', 'status.idle': '閒置',
  'status.unknown': '尚無狀態', 'status.stopped': '回應結束', 'status.ended': '已結束', 'status.lost': '無法確認狀態',
  'activity.read': '讀檔', 'activity.write': '修改檔案', 'activity.search': '搜尋', 'activity.execute': '執行指令',
  waited(ms) {
    const minutes = minutesOf(ms)
    return minutes >= 60 ? Math.floor(minutes / 60) + ' 小時' : minutes < 1 ? '未滿 1 分鐘' : minutes + ' 分鐘'
  },
  elapsed(ms) {
    const minutes = minutesOf(ms)
    return minutes >= 60 ? Math.floor(minutes / 60) + ' 小時 ' + minutes % 60 + ' 分鐘'
      : (minutes ? minutes + ' 分鐘 ' : '') + Math.floor(ms / 1000) % 60 + ' 秒'
  },
  mainAgent: '主代理', subagent: '子代理', ownershipLine: '歸屬線', delegationLine: '委派線',

  // Narrow and regular widths of the label column in the details panel.
  detailColumn: [52, 70],
  tool: '工具', role: '角色', status: '狀態', duration: '耗時', lastActivity: '最近活動',
  closeDetails: '關閉詳情', goToMain: '前往主代理',

  openSession: '開啟 session', viewDetails: '查看詳情', closeNotice: '關閉通知',
  copy: '複製', copied: '已複製',

  lostSubagent: '找不到原來的子代理，請重新選取。',
  offline: '目前無法連線至這個 session。',
  sessionEnded: '這個 session 已結束。',
  lostTerminal: '找不到原來的終端機，請重新選取。',
  lostAgent: '找不到原來的 agent，請重新選取。',
  lostFocus: '無法確認 session 焦點，已返回圖譜。',
  sessionClosed: '這個 session 已結束或連線中斷。',

  usage: '剩餘額度', noValue: '無資料',
  'usage.login': '需登入', 'usage.empty': '無資料', 'usage.expired': '已過期',
  expiredNote: '上次讀值已過期',
  weekly: '週', monthly: '月', period: '週期',
  remaining: value => '剩餘 ' + value, resets: time => time + ' 重置',

  newSpace: '新增工作區', newAgent: '新增 Agent', terminals: 'Terminal', closeSpace: '關閉工作區',
  chooseFolder: '選擇專案資料夾', newTerminal: '＋ 新增 Terminal', starting: '正在啟動…', cancel: '取消',
  spaceGone: '工作區已不存在。',
  closeWarning: (agents, working, terminals) => '會結束 ' + agents + ' 個 agent' +
    (working ? '（' + working + ' 個執行中）' : '') + '和 ' + terminals + ' 個 Terminal，無法復原。',
  folderFailed: '無法開啟資料夾選擇器，請再試一次。',
  spaceChanged: '工作區已變更，請回圖譜重新選取。',
  toolMissing: tool => 'Herdr 找不到已安裝的 ' + tool + '。',
  launchFailed: '無法啟動終端機，請確認專案資料夾仍可使用。',
  launchUnknown: '無法確認新終端機，請回圖譜重新選取。',
  launchTimeout: '已建立終端機，尚未確認所選工具。請回圖譜重新選取。',
  launchError: '無法確認啟動結果，請檢查 herdr-app 指令及圖譜。',
  closeFailed: '無法關閉工作區，請確認所在機器仍在線上。',
}

const english = {
  separator: ', ',
  back: 'Back to graph',
  openSettings: 'Open Herdr settings',
  minimize: 'Minimize', maximize: 'Maximize', close: 'Close',
  previousSpace: 'Previous workspace', nextSpace: 'Next workspace', noSpace: 'No workspaces',
  agentCount: n => count(n, 'agent'),
  dragShort: 'Drag to rotate', drag: 'Drag inside to rotate',
  swipeShort: 'Swipe to switch', swipe: 'Two-finger swipe to switch',
  addAgent: '＋ Add agent', addAgentHint: 'Start a main agent in this workspace',
  terminalCount: n => 'Terminals (' + n + ')',
  noAgents: 'No agents in this workspace', noAgentsHint: 'Add an agent below, or open a terminal',
  noSpaces: 'No workspaces yet. Click ＋ in the top bar to choose a project folder.',

  'tracking.ok': 'Tracking', 'tracking.disabled': 'Not enabled',
  'tracking.error': 'Tracking error', 'tracking.unknown': 'No data yet',

  'status.working': 'Working', 'status.blocked': 'Needs you', 'status.done': 'Done', 'status.idle': 'Idle',
  'status.unknown': 'No status yet', 'status.stopped': 'Response ended', 'status.ended': 'Ended', 'status.lost': 'Status unknown',
  'activity.read': 'Read file', 'activity.write': 'Edit file', 'activity.search': 'Search', 'activity.execute': 'Run command',
  waited(ms) {
    const minutes = minutesOf(ms)
    return minutes >= 60 ? Math.floor(minutes / 60) + 'h' : (minutes < 1 ? '<1' : minutes) + 'm'
  },
  elapsed(ms) {
    const minutes = minutesOf(ms)
    return minutes >= 60 ? Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min'
      : (minutes ? minutes + ' min ' : '') + Math.floor(ms / 1000) % 60 + ' s'
  },
  mainAgent: 'Main agent', subagent: 'Subagent', ownershipLine: 'ownership line', delegationLine: 'delegation line',

  detailColumn: [64, 80],
  tool: 'Tool', role: 'Role', status: 'Status', duration: 'Elapsed', lastActivity: 'Activity',
  closeDetails: 'Close details', goToMain: 'Go to main agent',

  openSession: 'Open session', viewDetails: 'View details', closeNotice: 'Close notification',
  copy: 'Copy', copied: 'Copied',

  lostSubagent: 'The original subagent is gone. Select it again.',
  offline: "Can't connect to this session right now.",
  sessionEnded: 'This session has ended.',
  lostTerminal: 'The original terminal is gone. Select it again.',
  lostAgent: 'The original agent is gone. Select it again.',
  lostFocus: "Couldn't confirm the session's focus. Returned to the graph.",
  sessionClosed: 'This session ended or lost its connection.',

  usage: 'Usage left', noValue: 'N/A',
  'usage.login': 'Sign in', 'usage.empty': 'No data', 'usage.expired': 'Stale',
  expiredNote: 'last reading is stale',
  weekly: 'wk', monthly: 'mo', period: 'period',
  remaining: value => value + ' left', resets: time => 'resets ' + time,

  newSpace: 'New workspace', newAgent: 'Add agent', terminals: 'Terminals', closeSpace: 'Close workspace',
  chooseFolder: 'Choose project folder', newTerminal: '＋ Add terminal', starting: 'Starting…', cancel: 'Cancel',
  spaceGone: 'This workspace no longer exists.',
  closeWarning: (agents, working, terminals) => 'This ends ' + count(agents, 'agent') +
    (working ? ' (' + working + ' working)' : '') + ' and ' + count(terminals, 'terminal') + ". It can't be undone.",
  folderFailed: "Couldn't open the folder picker. Try again.",
  spaceChanged: 'The workspace changed. Go back to the graph and select it again.',
  toolMissing: tool => "Herdr couldn't find " + tool + ' installed.',
  launchFailed: "Couldn't start the terminal. Check that the project folder is still available.",
  launchUnknown: "Couldn't confirm the new terminal. Go back to the graph and select it.",
  launchTimeout: "The terminal was created, but the tool isn't confirmed yet. Go back to the graph and select it.",
  launchError: "Couldn't confirm the launch. Check the herdr-app command and the graph.",
  closeFailed: "Couldn't close the workspace. Check that its machine is still online.",
}

export const languages = { 'zh-TW': chinese, en: english }
let current = chinese

// A layout file from before the language option leaves it undefined.
export function setLanguage(language) {
  current = languages[language] ?? chinese
}

export function t(key, ...values) {
  const entry = current[key]
  return typeof entry === 'function' ? entry(...values) : entry
}
