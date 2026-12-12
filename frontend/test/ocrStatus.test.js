import assert from 'node:assert/strict'
import test from 'node:test'
import { getOcrStatusLabel, ocrStatusFilterOptions, ocrStatusLabels } from '../src/ocrStatus.js'

test('getOcrStatusLabel returns known labels and falls back safely for unknown statuses', () => {
  for (const [status, label] of Object.entries(ocrStatusLabels)) {
    assert.equal(getOcrStatusLabel(status), label)
  }
  assert.equal(getOcrStatusLabel('unknown_state'), 'Unknown OCR status')
  assert.equal(getOcrStatusLabel('toString'), 'Unknown OCR status')
  assert.equal(getOcrStatusLabel(null), 'Unknown OCR status')
})

test('ocrStatusFilterOptions lists all option first followed by each status', () => {
  assert.deepEqual(ocrStatusFilterOptions[0], { value: 'all', label: 'All OCR states' })
  assert.equal(ocrStatusFilterOptions.length, Object.keys(ocrStatusLabels).length + 1)
  assert.deepEqual(
    ocrStatusFilterOptions.slice(1).map((option) => option.value),
    Object.keys(ocrStatusLabels),
  )
})
