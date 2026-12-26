// Turns the texts of render.mjs into Markdown. It knows only the tags used there and stops at any other.
const inline = (html) => html
  .replace(/<a href="([^"]*)">(.*?)<\/a>/gs, '[$2]($1)')
  .replace(/<b>(.*?)<\/b>/gs, '**$1**')
  .replace(/<span class="name">(.*?)<\/span>/gs, '`$1`')
  .replace(/\s+/g, ' ').trim()

const table = (html) => {
  const rows = [...html.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([, row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map(([, cell]) => inline(cell)))
  const line = (cells) => `| ${cells.join(' | ')} |`
  const caption = html.match(/<caption>(.*?)<\/caption>/s)?.[1]
  return [...(caption ? [`${inline(caption)}:`, ''] : []), line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n')
}

export function toMarkdown(html) {
  const text = html
    .replace(/<\/?(section|div)[^>]*>/g, '\n')
    .replace(/<table>(.*?)<\/table>/gs, (_, rows) => `\n\n${table(rows)}\n\n`)
    .replace(/<h([1-3])>(.*?)<\/h\1>/gs, (_, level, words) => `\n\n${'#'.repeat(level)} ${inline(words)}\n\n`)
    .replace(/<ul[^>]*>(.*?)<\/ul>/gs, (_, items) => `\n\n${[...items.matchAll(/<li>(.*?)<\/li>/gs)].map(([, item]) => `- ${inline(item)}`).join('\n')}\n\n`)
    .replace(/<p[^>]*>(.*?)<\/p>/gs, (_, words) => `\n\n${inline(words)}\n\n`)
  const left = text.match(/<\/?[a-z][^>]*>/)
  if (left) throw new Error(`to-markdown.mjs does not know ${left[0]}`)
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
    .split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n\s*\n/g, '\n\n').trim()
}
