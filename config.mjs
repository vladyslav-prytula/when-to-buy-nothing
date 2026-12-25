// The models and settings for one round. Chosen before any case was run.
export const CAP = 250            // most model calls in total, probes and retries included
export const PROBES_ALREADY_MADE = 7 // one "say ready" call per model, made by hand to see if it could be called
export const RUNS = 3
export const PARALLEL = 3
export const TIMEOUT_MS = 180_000
export const EFFORT = 'medium'

export const MODELS = [
  { id: 'claude-haiku-5-5', cli: 'claude' },
  { id: 'claude-sonnet-5-6', cli: 'claude' },
  { id: 'claude-opus-5-6', cli: 'claude' },
  { id: 'gpt-6.3-astra', cli: 'codex' },
  { id: 'gpt-6.2-sol', cli: 'codex' },
  { id: 'gpt-6.1-terra', cli: 'codex' },
  { id: 'gpt-6-luna', cli: 'codex' },
]

// Added after the main round was scored: gpt-6-luna had answered all 30 calls with 0 thinking tokens at medium effort.
// Same prompts and rules, higher effort. Reported apart from the main round.
export const FOLLOW_UP_EFFORT = 'high'
export const FOLLOW_UP_MODELS = [{ id: 'gpt-6-luna', cli: 'codex' }]

const CODEX_FEATURES_OFF = ['apps', 'plugins', 'shell_tool', 'unified_exec', 'multi_agent', 'multi_agent_v2', 'goals', 'memories',
  'browser_use', 'computer_use', 'image_generation', 'in_app_browser', 'code_mode', 'code_mode_host', 'tool_suggest',
  'skill_mcp_dependency_install', 'hooks', 'sleep_tool', 'view_image', 'pets', 'pets_creation', 'personality', 'remote_plugin', 'shell_snapshot']
const CODEX_SETTINGS = ['project_doc_max_bytes=0', 'include_permissions_instructions=false', 'include_apps_instructions=false',
  'include_environment_context=false', 'include_collaboration_mode_instructions=false', 'skills.include_instructions=false',
  'web_search="disabled"']

/** The command for one call. The prompt goes in on stdin. */
export function commandFor({ id, cli }, effort) {
  if (cli === 'claude') {
    return ['claude', '-p', '--safe-mode', '--setting-sources', '', '--strict-mcp-config', '--tools', '', '--disable-slash-commands',
      '--no-session-persistence', '--no-chrome', '--effort', effort, '--model', id, '--output-format', 'json']
  }
  const codex = ['codex', 'exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--no-subagents',
    '-s', 'read-only', '--json', '-m', id,
    ...[...CODEX_SETTINGS, `model_reasoning_effort="${effort}"`].flatMap((setting) => ['-c', setting]), ...CODEX_FEATURES_OFF.flatMap((name) => ['--disable', name]), '-']
  // Codex always loads a personal AGENTS.md and has no switch for it. On macOS this hides that one file from the call.
  const profile = `(version 1)(allow default)(deny file-read* (literal "${process.env.HOME}/.codex/AGENTS.md"))`
  return process.platform === 'darwin' ? ['sandbox-exec', '-p', profile, ...codex] : codex
}
