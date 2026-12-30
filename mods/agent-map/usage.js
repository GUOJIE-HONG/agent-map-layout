function localTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0 || ms > 8.64e15) return ''
  const time = new Date(ms)
  const pad = n => String(n).padStart(2, '0')
  return `${time.getMonth() + 1}/${time.getDate()} ${pad(time.getHours())}:${pad(time.getMinutes())}`
}

function periodLabel({ label, minutes }) {
  if (label === 'weekly') return '週'
  if (label === 'monthly') return '月'
  if (typeof label === 'string' && label.trim()) return label.trim()
  if (!Number.isInteger(minutes) || minutes <= 0) return '週期'
  return minutes % 60 ? minutes + 'm' : minutes / 60 + 'h'
}

function period(window) {
  const { used, resets } = window
  const remaining = Number.isFinite(used) && used >= 0 && used <= 100 ? 100 - used : null
  return { label: periodLabel(window), remaining, low: remaining !== null && remaining < 20, reset: localTime(resets) }
}

export function usageRows(text, now, previous = []) {
  return usageBatch(text, now, previous)?.rows ?? expiredUsage(previous)
}

export function expiredUsage(previous) {
  return previous.map(row => row.windows.length ? { ...row, status: '已過期' } : row)
}

export function usageBatch(text, now, previous = []) {
  let batch
  try {
    batch = JSON.parse(text?.replace(/^\uFEFF/, ''))
  } catch {
    // The provider rewrites its file in place. Never log a parse error with private fields.
  }
  if (!Array.isArray(batch?.accounts)) return null
  const { accounts, at } = batch
  const rows = []
  for (const account of accounts) {
    if (typeof account?.name !== 'string' || !account.name.trim()) continue
    const { agent, name } = account
    if (agent !== 'codex' && agent !== 'claude') continue
    const tool = agent === 'codex' ? 'Codex' : 'Claude'
    const display = name === agent ? tool : tool + ' · ' + name
    const periods = account.login_needed || !Array.isArray(account.windows) ? []
      : account.windows.filter(w => w && typeof w === 'object')
    const windows = account.stale && !account.login_needed && !periods.length
      ? previous.find(row => row.name === display)?.windows ?? []
      : periods.map(period)
    // checked is per account. The batch's at also advances on failed attempts.
    const { checked } = account
    const stale = account.stale || !Number.isFinite(checked) || checked > now || now - checked > 10 * 60000
      || windows.some((w, i) => w.reset && periods[i].resets <= now)
    const status = account.login_needed ? '需登入' : !windows.length ? '無資料' : stale ? '已過期' : ''
    rows.push({ name: display, status, windows })
  }
  return { rows, at: Number.isFinite(at) && at <= now ? at : 0 }
}

export function usagePercent(remaining) {
  if (remaining === null) return '無資料'
  if (remaining > 0 && remaining < 1) return '<1%'
  const rounded = Number(remaining.toFixed(1))
  return remaining < 20 && rounded === 20 ? '<20%' : rounded + '%'
}

export function usageDetails({ name, status, windows }) {
  const note = status === '已過期' ? '上次讀值已過期' : status
  const lines = [note ? name + ' · ' + note : name]
  for (const { label, remaining, reset } of windows) {
    const amount = (remaining === null ? '' : '剩餘 ') + usagePercent(remaining)
    lines.push(label + ' ' + amount + (reset ? ' · ' + reset + ' 重置' : ''))
  }
  return lines.join('\n')
}
