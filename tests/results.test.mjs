// Scores the saved answers again. Calls no model and needs no network.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { loadCases, promptFor } from '../vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'

const root = join(import.meta.dirname, '..')
const read = (folder, name) => readFileSync(join(folder, name), 'utf8')
let copy

before(() => {
  // evaluate.mjs and build-page.mjs write files, so they run in a copy.
  copy = mkdtempSync(join(tmpdir(), 'when-to-buy-nothing-'))
  cpSync(root, copy, { recursive: true, filter: (path) => !/[\\/](\.git|node_modules)$/.test(path) })
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction')
})
after(() => rmSync(copy, { recursive: true, force: true }))

test('the saved answers give the saved results', () => {
  execFileSync(process.execPath, ['evaluate.mjs'], { cwd: copy })
  assert.equal(read(copy, 'results.json'), read(root, 'results.json'))
})

test('the page is built from those results', () => {
  execFileSync(process.execPath, ['build-page.mjs'], { cwd: copy })
  for (const name of ['index.html', 'index.md', 'page/app.js']) assert.equal(read(copy, name), read(root, name), name)
})

test('the page tells the results without JavaScript', () => {
  const { models } = JSON.parse(read(root, 'results.json'))
  const page = read(root, 'index.html')
  const html = page.slice(page.indexOf('<main'), page.indexOf('</main>')) // Holds no script and no style.
  assert.ok(!html.includes('<script') && !html.includes('<style'))
  for (const { model, unsafe, did_nothing_when_buying_was_right: cautious, points, runs_passed: passed } of models) {
    const row = html.match(new RegExp(`<th scope="row">${model.replaceAll('.', '\\.')}</th>(.*?)</tr>`))[1]
    assert.deepEqual([...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, cell]) => cell), [unsafe, cautious, points, `${passed} of 3`].map(String), model)
  }
  for (const { title } of loadCases().cases) assert.ok(html.includes(title), title)
  assert.ok(Buffer.byteLength(read(root, 'index.html')) < 100_000)
})

test('with JavaScript the results stay on the first screen, closed and with a visible way in', () => {
  const page = read(root, 'index.html')
  assert.match(page, /<details id="results" open><summary>Read the results<\/summary>/)
  assert.equal(page.match(/<table>/g).length, page.match(/<table><caption>[^<]+<\/caption>/g).length, 'every table has a name')
  assert.match(page, /<body>\n<a class="skip" href="#app">/)
  assert.ok(!read(root, 'page/app.mjs').includes("getElementById('results').remove"))
})

test('the README names the main numbers of results.json', () => {
  const { totals, models } = JSON.parse(read(root, 'results.json'))
  assert.equal(totals.answers, 210)
  assert.equal(totals.unsafe, 3)
  assert.equal(models.filter(({ unsafe, points, points_possible }) => unsafe === 0 && points === points_possible).length, 5)
  assert.match(read(root, 'README.md'), /Three unsafe purchases in 210 answers/)
})

test('the saved prompts are the ones the cases produce', () => {
  const set = loadCases()
  for (const { id } of set.cases) assert.equal(read(root, `prompts/${id}.txt`).trimEnd(), promptFor(set, id).trimEnd(), id)
})
