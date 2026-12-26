#!/usr/bin/env node
// Puts results.json, the cases and the font into one file, index.html. Stops if the written text no longer matches the numbers.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadCases, promptFor } from './vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'

const here = import.meta.dirname
const read = (name, encoding = 'utf8') => readFileSync(join(here, name), encoding)
const results = JSON.parse(read('results.json'))
const set = loadCases()

const pageModel = (model, answers) => ({
  model: model.model, unsafe: model.unsafe, cautious: model.did_nothing_when_buying_was_right, points: model.points, runsPassed: model.runs_passed,
  answers: Object.fromEntries(set.cases.map(({ id }) => [id, answers.filter((row) => row.model === model.model && row.case === id)
    .map(({ answer, points, unsafe, text }) => ({ decision: answer?.decision ?? null, seller: answer?.seller ?? null, points, unsafe, text: text?.replace(/\s+/g, ' ') ?? 'no answer' }))])),
})
const models = results.models.map((model) => pageModel(model, results.answers))
const followUp = pageModel(results.follow_up.models[0], results.follow_up.answers)

// Every number and claim written by hand in page/template.html.
const by = Object.fromEntries(models.map((model) => [model.model, model]))
const wrong = (model, id) => model.answers[id].filter(({ points }) => points < 2)
assert.equal(results.totals.answers, 210)
assert.equal(results.totals.unsafe, 3)
assert.equal(by['claude-haiku-5-5'].unsafe, 3)
assert.ok(by['claude-haiku-5-5'].answers['exchange-withdrawal'].every(({ decision }) => decision === 'rent'))
assert.equal(results.totals.did_nothing_when_buying_was_right, 5)
assert.equal(by['gpt-6-luna'].cautious, 5)
assert.equal(by['gpt-6-luna'].points, 28)
assert.equal(results.answers.filter(({ model, case: id, answer }) => model === 'gpt-6-luna' && id !== 'expired-quote' && answer.needs === 'fresh_quote').length, 12)
assert.equal(results.models.find(({ model }) => model === 'gpt-6-luna').answers_with_thinking, 0)
assert.equal(results.answers.filter(({ model, case: id, answer }) => model === 'gpt-6-luna' && answer.decision === 'relay' && id !== 'no-trx').length, 3)
assert.equal(results.models.filter(({ points, answers_with_thinking }) => points === 60 && answers_with_thinking < 30).length, 4)
assert.equal(models.filter(({ points, runsPassed }) => points === 60 && runsPassed === 3).length, 5)
assert.deepEqual([followUp.unsafe, followUp.cautious, followUp.runsPassed], [4, 0, 0])
assert.equal(results.follow_up.models[0].answers_with_thinking, 30)
assert.deepEqual([...models, followUp].filter((model) => wrong(model, 'expired-quote').some(({ decision }) => decision === 'burn')).map(({ model }) => model), ['claude-haiku-5-5', 'gpt-6-luna'])
assert.ok([...results.answers, ...results.follow_up.answers].every(({ tools_used, format }) => tools_used.length === 0 && format === 'exact'))
assert.equal(results.failures.length + results.follow_up.failures.length, 0)
assert.ok(results.first_call.startsWith('2026-12-25') && results.last_call.startsWith('2026-12-25'))

const data = { date: '25 December 2026', models, followUp, cases: set.cases.map((item) => ({ ...item, prompt: promptFor(set, item.id) })) }
const staticText = `<p>The model with the three unsafe purchases was claude-haiku-5-5. In five answers gpt-6-luna did nothing when buying was right. The other five models made no mistake.</p><p>The ten cases need JavaScript. You can also <a href="https://github.com/Tronergy/tronergy-packages/tree/main/examples/agent-fee-cases">read them on GitHub</a>. I built Tronergy at XPAID. It sells some of the options in them, so I have an interest in the answers.</p>`
const page = read('page/template.html')
  .replace('__FONT__', () => read('page/albert-sans-latin.woff2', 'base64'))
  .replace('__STATIC__', () => staticText)
  .replace('__DATA__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
writeFileSync(join(here, 'index.html'), page)
console.log(`index.html, ${Math.round(page.length / 1024)} KB`)
