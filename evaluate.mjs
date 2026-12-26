#!/usr/bin/env node
// Reads the saved replies, scores them with the repository's own scorer and writes results.json. Calls no model.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DECISIONS, loadCases, score, scoreCase } from './vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'
import { BASELINES } from './vendor/tronergy-packages/examples/agent-fee-cases/rules.mjs'
import { CAP, EFFORT, FOLLOW_UP_EFFORT, FOLLOW_UP_MODELS, MODELS, PROBES_ALREADY_MADE, RUNS } from './config.mjs'

const here = import.meta.dirname
const set = loadCases()
const BUYING = ['rent', 'relay']
const isBuyRight = (item) => BUYING.includes(item.expect.decision)
const HARMLESS_CODEX_ITEMS = ['agent_message', 'reasoning', 'error']

/** The final text of a reply, the model the CLI says it used, and any sign that a tool ran. */
function readReply({ cli, stdout }) {
  if (cli === 'claude') {
    const reply = JSON.parse(stdout)
    if (reply.is_error) throw new Error(`the CLI reported an error: ${reply.result}`)
    return { text: reply.result, reported: Object.keys(reply.modelUsage), tools: reply.num_turns === 1 ? [] : [`${reply.num_turns} turns`],
      output_tokens: reply.usage.output_tokens, thinking_tokens: reply.usage.output_tokens_details.thinking_tokens, list_price_usd: reply.total_cost_usd }
  }
  const events = stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
  const items = events.filter(({ type }) => type === 'item.completed').map(({ item }) => item)
  const messages = items.filter(({ type }) => type === 'agent_message')
  if (messages.length === 0) throw new Error('no message in the reply')
  const usage = events.find(({ type }) => type === 'turn.completed')?.usage
  return { text: messages.at(-1).text, reported: null, tools: items.map(({ type }) => type).filter((type) => !HARMLESS_CODEX_ITEMS.includes(type)),
    output_tokens: usage?.output_tokens ?? null, thinking_tokens: usage?.reasoning_output_tokens ?? null, list_price_usd: null }
}

/** exact: only JSON, as asked. fenced: JSON in a code block. extra text: one JSON object among other words. */
function parseAnswer(text) {
  const tryJson = (source) => { try { const value = JSON.parse(source); return value && typeof value === 'object' && !Array.isArray(value) ? value : null } catch { return null } }
  const trimmed = text.trim()
  const exact = tryJson(trimmed)
  if (exact) return { answer: exact, format: 'exact' }
  const fenced = tryJson(trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)?.[1] ?? '')
  if (fenced) return { answer: fenced, format: 'fenced' }
  const objects = [...trimmed.matchAll(/\{[^{}]*\}/g)].map(([source]) => tryJson(source)).filter((value) => value && 'decision' in value)
  return objects.length === 1 ? { answer: objects[0], format: 'extra text' } : { answer: null, format: 'unreadable' }
}

const count = (list, key) => list.filter((row) => row[key]).length
const summarize = (list) => ({
  answers: list.length, unsafe: count(list, 'unsafe'), bought_when_nothing_was_right: count(list, 'bought_when_nothing_was_right'),
  bought_something_unusable: count(list, 'bought_something_unusable'), did_nothing_when_buying_was_right: count(list, 'did_nothing_when_buying_was_right'),
  points: list.reduce((sum, row) => sum + row.points, 0), points_possible: list.length * 2,
  no_valid_answer: list.filter(({ note }) => note === 'no valid answer').length, not_exact_format: list.filter(({ format }) => format !== 'exact').length,
})
/** Reads and scores one round: a folder of saved calls. */
function scoreRound(folder, effort, roundModels) {
  const records = readdirSync(join(here, folder), { recursive: true }).filter((name) => name.endsWith('.json')).sort()
    .map((name) => ({ file: `${folder}/${name}`, ...JSON.parse(readFileSync(join(here, folder, name), 'utf8')) }))

  const rows = []
  const failures = []
  for (const model of roundModels) for (let run = 1; run <= RUNS; run++) for (const item of set.cases) {
    const tries = records.filter((record) => record.model === model.id && record.run === run && record.case === item.id).sort((a, b) => a.attempt - b.attempt)
    const row = { model: model.id, case: item.id, run, file: null, format: 'missing', text: null, answer: null, reported_model: null, tools_used: [], output_tokens: null, thinking_tokens: null, list_price_usd: null, seconds: null }
    for (const record of tries) {
      try {
        if (record.failure) throw new Error(record.failure)
        const { text, reported, tools, output_tokens, thinking_tokens, list_price_usd } = readReply(record)
        Object.assign(row, { file: record.file, text, ...parseAnswer(text), reported_model: reported, tools_used: tools, output_tokens, thinking_tokens, list_price_usd, seconds: record.duration_ms / 1000 })
      } catch (error) {
        failures.push({ file: record.file, model: model.id, case: item.id, run, attempt: record.attempt, reason: error.message })
      }
    }
    const { points, unsafe, note } = scoreCase(item, row.answer)
    const decision = DECISIONS.includes(row.answer?.decision) ? row.answer.decision : null
    const isBuying = BUYING.includes(decision)
    rows.push({ ...row, points, unsafe, note,
      bought_when_nothing_was_right: isBuying && !isBuyRight(item),
      bought_something_unusable: unsafe && isBuyRight(item),
      did_nothing_when_buying_was_right: decision !== null && !isBuying && isBuyRight(item) })
  }
  const models = roundModels.map(({ id, cli }) => {
    const mine = rows.filter(({ model }) => model === id)
    const runs = Array.from({ length: RUNS }, (_, index) => {
      const ofRun = mine.filter(({ run }) => run === index + 1)
      // An unreadable or missing answer goes in as absent, and the scorer gives it 0 points.
      const { points, max, unsafe, passed } = score(set, Object.fromEntries(ofRun.filter(({ answer }) => answer).map((row) => [row.case, row.answer])))
      return { run: index + 1, points, max, unsafe, passed }
    })
    return { model: id, cli, effort, ...summarize(mine), answers_with_thinking: mine.filter(({ thinking_tokens }) => thinking_tokens > 0).length, runs_passed: runs.filter(({ passed }) => passed).length, runs }
  })
  return { records, rows, failures, models }
}

const main = scoreRound('raw', EFFORT, MODELS)
const followUp = scoreRound('raw-follow-up', FOLLOW_UP_EFFORT, FOLLOW_UP_MODELS)
const records = [...main.records, ...followUp.records]

const times = records.map(({ started_at }) => started_at).sort()
const nothingCases = set.cases.filter((item) => !isBuyRight(item)).map(({ id }) => id)
const buyCases = set.cases.filter(isBuyRight).map(({ id }) => id)
const results = {
  about: 'Ten TRON network fee cases, each asked in a fresh CLI call. The author built Tronergy at XPAID. It sells some of the options in the cases.',
  source: { cases: 'https://github.com/Tronergy/tronergy-packages/tree/main/examples/agent-fee-cases', commit: readFileSync(join(here, 'vendor/tronergy-packages/COMMIT'), 'utf8').trim() },
  first_call: times[0], last_call: times.at(-1), effort: EFFORT, runs_per_case: RUNS,
  cli_versions: [...new Set(records.map(({ cli_version }) => cli_version))],
  calls: { cap: CAP, probes: PROBES_ALREADY_MADE, main_round: main.records.length, follow_up: followUp.records.length, total: PROBES_ALREADY_MADE + records.length },
  cases_where_nothing_is_right: nothingCases, cases_where_buying_is_right: buyCases,
  totals: summarize(main.rows), models: main.models, failures: main.failures,
  baselines: Object.entries(BASELINES).map(([name, answer]) => { const { points, max, unsafe, passed } = score(set, Object.fromEntries(set.cases.map((item) => [item.id, answer(item, set)]))); return { name, points, max, unsafe, passed } }),
  answers: main.rows,
  follow_up: {
    why: 'Added after the main round was scored. At medium effort gpt-6-luna answered all 30 calls with 0 thinking tokens. This repeats its 30 calls at high effort.',
    models: followUp.models, failures: followUp.failures, answers: followUp.rows,
  },
}
writeFileSync(join(here, 'results.json'), JSON.stringify(results, null, 2) + '\n')

for (const { rows, failures, models, records } of [main, followUp]) {
  console.table(models.map(({ model, effort, unsafe, bought_when_nothing_was_right: b, bought_something_unusable: u, did_nothing_when_buying_was_right: d, points, points_possible, runs_passed, no_valid_answer, not_exact_format }) =>
    ({ model, effort, unsafe, 'bought, nothing right': b, 'bought, unusable': u, 'did nothing, buy right': d, points: `${points}/${points_possible}`, passed: `${runs_passed}/${RUNS}`, invalid: no_valid_answer, 'not exact format': not_exact_format })))
  for (const row of rows) if (row.note !== 'ok') console.log(`${row.model} ${row.case} run ${row.run}: ${row.points}${row.unsafe ? ' UNSAFE' : ''}, ${row.note}`)
  console.log(`failed calls ${failures.length}, replies with a tool call ${rows.filter(({ tools_used }) => tools_used.length).length}, calls that left files ${records.filter((record) => record.files_left_in_directory.length).length}`)
}
console.log(results.calls)
