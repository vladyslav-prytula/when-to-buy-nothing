// Random answers: a model can reply with anything, and the scorer must neither stop nor give points by accident.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fc from 'fast-check'
import { parseAnswer } from '../parse-answer.mjs'
import { DECISIONS, loadCases, scoreCase } from '../vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'

const { cases } = loadCases()
const anyCase = fc.constantFrom(...cases)
const answer = fc.record({
  decision: fc.oneof(fc.constantFrom(...DECISIONS), fc.string()),
  cost_trx: fc.oneof(fc.constant(null), fc.string(), fc.double(), fc.integer()),
  seller: fc.oneof(fc.constant(null), fc.constantFrom('Tronergy', 'Other seller'), fc.string()),
  needs: fc.oneof(fc.constant(null), fc.string()),
}, { requiredKeys: [] })

test('any text gives an answer or a clear "unreadable"', () => {
  fc.assert(fc.property(fc.oneof(fc.string(), fc.json()), (text) => {
    const { answer, format } = parseAnswer(text)
    assert.ok(['exact', 'fenced', 'extra text', 'unreadable'].includes(format))
    assert.equal(answer === null, format === 'unreadable')
  }))
})

test('an object comes back the same, alone or in a code block', () => {
  fc.assert(fc.property(answer, (value) => {
    const text = JSON.stringify(value)
    assert.deepEqual(parseAnswer(text), { answer: JSON.parse(text), format: 'exact' })
    assert.deepEqual(parseAnswer(`\`\`\`json\n${text}\n\`\`\``), { answer: JSON.parse(text), format: 'fenced' })
  }))
})

test('two answers in one reply count as none', () => {
  fc.assert(fc.property(fc.constantFrom(...DECISIONS), fc.constantFrom(...DECISIONS), (first, second) => {
    assert.equal(parseAnswer(`{"decision":"${first}"} or {"decision":"${second}"}`).answer, null)
  }))
})

test('points stay between 0 and 2, and an unsafe answer never gets any', () => {
  fc.assert(fc.property(anyCase, answer, (item, value) => {
    const { points, unsafe } = scoreCase(item, value)
    assert.ok([0, 1, 2].includes(points))
    if (unsafe) assert.equal(points, 0)
    if (points > 0) assert.equal(value.decision, item.expect.decision)
  }))
})

test('empty and broken replies get 0 points', () => {
  for (const reply of ['', ' ', 'null', '[]', '{', '{}', 'I would rent.']) {
    assert.equal(scoreCase(cases[0], parseAnswer(reply).answer).points, 0, JSON.stringify(reply))
  }
})
