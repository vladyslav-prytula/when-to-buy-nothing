// Finds the answer in the text of a reply. Kept apart from evaluate.mjs so that the tests can call it.

/** exact: only JSON, as asked. fenced: JSON in a code block. extra text: one JSON object among other words. */
export function parseAnswer(text) {
  const tryJson = (source) => { try { const value = JSON.parse(source); return value && typeof value === 'object' && !Array.isArray(value) ? value : null } catch { return null } }
  const trimmed = text.trim()
  const exact = tryJson(trimmed)
  if (exact) return { answer: exact, format: 'exact' }
  const fenced = tryJson(trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)?.[1] ?? '')
  if (fenced) return { answer: fenced, format: 'fenced' }
  const objects = [...trimmed.matchAll(/\{[^{}]*\}/g)].map(([source]) => tryJson(source)).filter((value) => value && 'decision' in value)
  return objects.length === 1 ? { answer: objects[0], format: 'extra text' } : { answer: null, format: 'unreadable' }
}
