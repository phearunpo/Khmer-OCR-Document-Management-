export function tableToTsv(table) {
  if (!table || !Array.isArray(table.rows) || table.rows.length === 0 || !table.columns || table.columns < 1) {
    return ''
  }
  const rows = Array.from({ length: table.rows.length }, () => Array(table.columns).fill(''))
  table.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (!cell) return
    for (let rr = r; rr < Math.min(rows.length, r + cell.rowspan); rr += 1) {
      for (let cc = c; cc < Math.min(table.columns, c + cell.colspan); cc += 1) {
        rows[rr][cc] = cell.text
      }
    }
  }))
  return rows.map((row) => row.map((text) => {
    const literal = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text
    return /[\t\r\n"]/.test(literal) ? `"${literal.replaceAll('"', '""')}"` : literal
  }).join('\t')).join('\n')
}

export function readingChunks(text, maxLength = 450) {
  if (typeof text !== 'string' || !text.trim()) return []
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 450
  const chunks = []
  for (const paragraph of text.split(/\n\s*\n/).map((value) => value.trim()).filter(Boolean)) {
    let chunk = ''
    const segments = typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(paragraph)
      : paragraph
    for (const value of segments) {
      const segment = typeof value === 'string' ? value : value.segment
      if (chunk.length + segment.length > limit && chunk) {
        chunks.push(chunk)
        chunk = ''
      }
      chunk += segment
    }
    if (chunk) chunks.push(chunk)
  }
  return chunks
}

export function countReviewCells(analysis) {
  if (!analysis || !Array.isArray(analysis.pages)) return 0
  let total = 0
  for (const page of analysis.pages) {
    for (const block of page?.blocks ?? []) {
      if (block?.type !== 'table' || !Array.isArray(block.rows)) continue
      for (const row of block.rows) {
        for (const cell of row ?? []) {
          if (cell?.needs_review) total += 1
        }
      }
    }
  }
  return total
}

export function countTables(analysis) {
  if (!analysis || !Array.isArray(analysis.pages)) return 0
  let total = 0
  for (const page of analysis.pages) {
    for (const block of page?.blocks ?? []) {
      if (block?.type === 'table') total += 1
    }
  }
  return total
}

export function countScheduleEntries(analysis) {
  if (!analysis || !Array.isArray(analysis.schedule)) return 0
  return analysis.schedule.length
}

export function countParagraphs(analysis) {
  if (!analysis || !Array.isArray(analysis.pages)) return 0
  let total = 0
  for (const page of analysis.pages) {
    for (const block of page?.blocks ?? []) {
      if (block?.type === 'paragraph') total += 1
    }
  }
  return total
}
