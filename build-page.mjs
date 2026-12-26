#!/usr/bin/env node
// Builds index.html, index.md and page/app.js from results.json and the cases. Stops if the written text no longer matches the numbers.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSync } from 'esbuild'
import { resultsBelow, resultsBody, startBody } from './page/render.mjs'
import { toMarkdown } from './page/to-markdown.mjs'
import { loadCases, promptFor } from './vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'

const here = import.meta.dirname
const read = (name) => readFileSync(join(here, name), 'utf8')
const write = (name, text) => {
  writeFileSync(join(here, name), text)
  console.log(`${name}, ${Math.round(Buffer.byteLength(text) / 1024)} KB`)
}
const results = JSON.parse(read('results.json'))
const set = loadCases()

const pageModel = (model, answers) => ({
  model: model.model, unsafe: model.unsafe, cautious: model.did_nothing_when_buying_was_right, points: model.points, runsPassed: model.runs_passed,
  answers: Object.fromEntries(set.cases.map(({ id }) => [id, answers.filter((row) => row.model === model.model && row.case === id)
    .map(({ answer, points, unsafe, text }) => ({ decision: answer?.decision ?? null, seller: answer?.seller ?? null, points, unsafe, text: text?.replace(/\s+/g, ' ') ?? 'no answer' }))])),
})
const models = results.models.map((model) => pageModel(model, results.answers))
const followUp = pageModel(results.follow_up.models[0], results.follow_up.answers)

// Every number and claim written by hand in page/render.mjs.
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

// Change this date when the text of the page changes.
const updated = { iso: '2026-12-27', text: '27 December 2026' }
const site = 'https://vladyslav-prytula.github.io/'
const address = `${site}when-to-buy-nothing/`
const title = 'When to buy nothing: AI models tested | Vladyslav Prytula'
const description = 'I gave seven AI models ten small decisions about a payment fee. Answer them yourself, then see what went wrong in 210 answers.'
assert.ok(title.length <= 60 && description.length >= 110 && description.length <= 135)

const author = { '@type': 'Person', '@id': `${site}#me`, name: 'Vladyslav Prytula', jobTitle: 'Product engineer and React Native developer', url: site }
const structured = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebPage', '@id': `${address}#page`, url: address, name: title, description, inLanguage: 'en', datePublished: '2026-12-25', dateModified: updated.iso,
      author, isPartOf: { '@id': `${site}#site` }, mainEntity: { '@id': `${address}#data` }, breadcrumb: { '@id': `${address}#path` },
      primaryImageOfPage: { '@type': 'ImageObject', url: `${address}share.png`, width: 1200, height: 630 } },
    { '@type': 'Dataset', '@id': `${address}#data`, name: 'Answers of seven AI models to ten payment decisions', url: address,
      description: `${results.totals.answers} answers of seven AI models to ten decisions about a TRON network fee, three runs each, with the points for every answer, and a second round with one model.`,
      license: 'https://github.com/vladyslav-prytula/when-to-buy-nothing/blob/main/LICENSE', isAccessibleForFree: true, creator: author, datePublished: '2026-12-25',
      temporalCoverage: '2026-12-25', keywords: ['AI agents', 'payments', 'benchmark'], variableMeasured: ['Unsafe purchases', 'Points', 'Runs passed'],
      distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${address}results.json` } },
    { '@type': 'BreadcrumbList', '@id': `${address}#path`, itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Vladyslav Prytula', item: site },
      { '@type': 'ListItem', position: 2, name: 'When to buy nothing', item: address },
    ] },
  ],
}

const script = buildSync({
  entryPoints: [join(here, 'page/app.mjs')], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8',
  define: { PAGE_DATA: JSON.stringify(data) }, banner: { js: '// Made by build-page.mjs from page/app.mjs, page/render.mjs and results.json. Do not edit.' },
}).outputFiles[0].text
write('page/app.js', script)

const start = startBody()
write('index.html', read('page/template.html')
  .replace('__TITLE__', () => title)
  .replaceAll('__DESCRIPTION__', () => description)
  .replace('__STRUCTURED_DATA__', () => JSON.stringify(structured).replaceAll('<', '\\u003c'))
  .replace('__START__', () => start)
  .replace('__RESULTS__', () => resultsBelow(data, { isOpen: true }))
  .replace('__UPDATED__', () => updated.iso)
  .replace('__UPDATED_TEXT__', () => updated.text)
  .replace('__APP_HASH__', () => createHash('sha256').update(script).digest('hex').slice(0, 10)))

const links = `By [Vladyslav Prytula](${site}), product engineer and React Native developer in Bratislava. Updated on ${updated.text}. The page with the ten cases to answer yourself: <${address}>`
write('index.md', `${toMarkdown(start.replace(/<(p|div) class="[^"]*needs-script">.*?<\/\1>/gs, '') + resultsBody(data, { isStatic: true }))}\n\n${links}\n`)
