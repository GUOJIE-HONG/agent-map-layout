// CLI process keys and OSC application names can differ.
export const tools = { codex: 'Codex', claude: 'Claude Code', terminal: 'Terminal' }

export function toolKey(program) {
  if (program === 'claude-code') return 'claude'
  if (program === 'codex' || program === 'claude') return program
}
