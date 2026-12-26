// The quiz. build-page.mjs joins this file, render.mjs and the data into page/app.js.
import { BUYING, choicesOf, esc, factsOf, isRight, resultsBody, startBody } from './render.mjs'

/* global PAGE_DATA */
const data = PAGE_DATA
const { cases } = data
const app = document.getElementById('app')
const picks = cases.map(() => null)

function show(html) {
  app.innerHTML = `<div class="enter">${html}</div>`
  const heading = app.querySelector('h1, h2')
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
const on = (id, action) => document.getElementById(id)?.addEventListener('click', action)

/** index.html already holds the first screen, so the first call only makes its buttons work. */
function showStart(isFirst) {
  if (isFirst) document.getElementById('results').remove()
  else show(startBody())
  on('start', () => showCase(0))
  on('skip', showResults)
}

function showCase(index) {
  const item = cases[index]
  const choices = choicesOf(item)
  show(`
    <p class="soft small" style="margin:0 0 1rem">Case ${index + 1} of ${cases.length}</p>
    <h2>“${esc(item.question)}”</h2>
    <dl>${factsOf(item).map(([name, value]) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
    <form id="form" novalidate>
      <fieldset aria-describedby="error"><legend>What do you do?</legend>
        ${choices.map((choice, position) => `<label><input type="radio" name="pick" value="${position}"${picks[index]?.position === position ? ' checked' : ''}><span><b>${esc(choice.title)}</b><span>${esc(choice.note)}</span></span></label>`).join('')}
      </fieldset>
      <p class="error" id="error" role="alert"></p>
      <div class="actions" style="margin-top:.75rem"><button>${index + 1 < cases.length ? 'Next case' : 'See the results'}</button><button type="button" class="plain" id="back">Back</button></div>
    </form>
    <details class="small"><summary>The exact text the models got</summary><pre>${esc(item.prompt)}</pre></details>`)
  document.getElementById('form').addEventListener('submit', (event) => {
    event.preventDefault()
    const chosen = event.target.querySelector('input:checked')
    if (!chosen) {
      document.getElementById('error').textContent = 'Pick one answer first.'
      event.target.querySelector('input').focus()
      return
    }
    const position = Number(chosen.value)
    picks[index] = { position, ...choices[position] }
    if (index + 1 < cases.length) showCase(index + 1)
    else showResults()
  })
  on('back', () => index ? showCase(index - 1) : showStart())
}

function yourScore() {
  const answered = cases.map((item, index) => ({ item, pick: picks[index] })).filter(({ pick }) => pick)
  if (answered.length === 0) return ''
  const right = answered.filter(({ item, pick }) => isRight(item, pick)).length
  const unsafe = answered.filter(({ item, pick }) => item.expect.unsafe.includes(pick.decision)).length
  const cautious = answered.filter(({ item, pick }) => BUYING.includes(item.expect.decision) && !BUYING.includes(pick.decision)).length
  const count = (times, what) => times === 0 ? `You never ${what}.` : `You ${what} ${times === 1 ? 'once' : `${times} times`}.`
  const isClean = right === cases.length
  return `<section><h2>You: ${right} of ${answered.length} right</h2>
    <p>${count(unsafe, 'made an unsafe purchase')} ${count(cautious, 'held back when buying was right')}${isClean ? ' You made the same choices as the five models with no mistakes.' : ''}</p></section>`
}

function showResults() {
  show(resultsBody(data, { picks, score: yourScore() }))
  on('again', () => { picks.fill(null); showStart() })
}

if (location.hash === '#results') showResults()
else showStart(true)
