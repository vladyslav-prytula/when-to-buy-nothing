#!/usr/bin/env node
// Asks every model every case, RUNS times, through CLIs that are already signed in. Saves each reply before anything reads it.
//   node run.mjs --dry-run   write the prompts and print the plan, call nothing
//   node run.mjs             make the calls that have no saved file yet
//   node run.mjs --follow-up the same for the follow-up round, saved in raw-follow-up/
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadCases, promptFor } from './vendor/tronergy-packages/examples/agent-fee-cases/score.mjs'
import { CAP, EFFORT, FOLLOW_UP_EFFORT, FOLLOW_UP_MODELS, MODELS, PARALLEL, PROBES_ALREADY_MADE, RUNS, TIMEOUT_MS, commandFor } from './config.mjs'

const here = import.meta.dirname
const isDryRun = process.argv.includes('--dry-run')
const isFollowUp = process.argv.includes('--follow-up')
const [folder, effort, models] = isFollowUp ? ['raw-follow-up', FOLLOW_UP_EFFORT, FOLLOW_UP_MODELS] : ['raw', EFFORT, MODELS]
const set = loadCases()
const hideHome = (text) => text.replaceAll(process.env.HOME, '~')
const savedCalls = () => ['raw', 'raw-follow-up'].filter((name) => existsSync(join(here, name)))
  .flatMap((name) => readdirSync(join(here, name), { recursive: true })).filter((name) => name.endsWith('.json')).length

const prompts = Object.fromEntries(set.cases.map((item) => {
  const prompt = promptFor(set, item.id)
  if (prompt.includes(item.expect.why) || prompt.includes('expect') || prompt.includes('unsafe')) throw new Error(`The prompt for ${item.id} gives the answer away`)
  mkdirSync(join(here, 'prompts'), { recursive: true })
  writeFileSync(join(here, 'prompts', `${item.id}.txt`), prompt)
  return [item.id, prompt]
}))

// One full round at a time, so a slow hour or an outage touches every model.
const jobs = []
for (let run = 1; run <= RUNS; run++) for (const item of set.cases) for (const model of models) jobs.push({ run, caseId: item.id, model })
const fileFor = ({ run, caseId, model }, attempt) => join(here, folder, model.id, `${caseId}.run${run}${attempt > 1 ? `.attempt${attempt}` : ''}.json`)

let used = PROBES_ALREADY_MADE + savedCalls()
console.log(`${jobs.length} calls planned, ${used} already used, cap ${CAP}`)
if (isDryRun) process.exit()

// No API keys and no session variables reach the CLI: only what it needs to find its own sign-in.
const env = { HOME: process.env.HOME, USER: process.env.USER, PATH: process.env.PATH, TERM: 'dumb' }
const versions = Object.fromEntries([...new Set(models.map(({ cli }) => cli))].map((cli) => [cli, execFileSync(cli, ['--version'], { env, encoding: 'utf8' }).trim()]))

function call(job, attempt) {
  return new Promise((resolve) => {
    const cwd = mkdtempSync(join(tmpdir(), 'fee-case-'))
    const [command, ...args] = commandFor(job.model, effort)
    const startedAt = new Date()
    const child = spawn(command, args, { cwd, env })
    let stdout = '', stderr = '', isTimeout = false, spawnError = null
    const timer = setTimeout(() => { isTimeout = true; child.kill('SIGKILL') }, TIMEOUT_MS)
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.stdin.on('error', () => {})
    child.on('error', (error) => { spawnError = error.message })
    child.on('close', (exitCode) => {
      clearTimeout(timer)
      const filesLeft = readdirSync(cwd)
      rmSync(cwd, { recursive: true })
      const failure = spawnError ?? (isTimeout ? `timeout after ${TIMEOUT_MS} ms` : exitCode !== 0 ? `exit code ${exitCode}` : null)
      const record = {
        model: job.model.id, case: job.caseId, run: job.run, attempt, effort,
        cli: job.model.cli, cli_version: versions[job.model.cli], started_at: startedAt.toISOString(), duration_ms: Date.now() - startedAt,
        prompt_file: `prompts/${job.caseId}.txt`, prompt_sha256: createHash('sha256').update(prompts[job.caseId]).digest('hex'),
        command: [command, ...args].map(hideHome), failure, files_left_in_directory: filesLeft, stdout: hideHome(stdout), stderr: hideHome(stderr),
      }
      const file = fileFor(job, attempt)
      mkdirSync(join(file, '..'), { recursive: true })
      writeFileSync(file, JSON.stringify(record, null, 2) + '\n')
      console.log(`${job.model.id} ${job.caseId} run ${job.run}: ${failure ?? `${record.duration_ms} ms`}`)
      resolve(failure)
    })
    child.stdin.end(prompts[job.caseId])
  })
}

async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    if (existsSync(fileFor(job, 1))) continue
    // A failed call gets one more try. Both files stay. An answer we dislike or cannot read is never asked again.
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (used >= CAP) { console.log('Cap reached'); return }
      used++
      if (!await call(job, attempt)) break
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker))
console.log(`done, ${used} of ${CAP} calls used, probes included`)
