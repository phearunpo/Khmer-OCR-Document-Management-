import assert from 'node:assert/strict'
import test from 'node:test'
import { getOcrStatusLabel, ocrStatusLabels } from '../src/ocrStatus.js'

test('getOcrStatusLabel returns known labels and falls back safely for unknown statuses', () => {
  for (const [status, label] of Object.entries(ocrStatusLabels)) {
    assert.equal(getOcrStatusLabel(status), label)
  }
  assert.equal(getOcrStatusLabel('unknown_state'), 'Unknown OCR status')
  assert.equal(getOcrStatusLabel('toString'), 'Unknown OCR status')
  assert.equal(getOcrStatusLabel(null), 'Unknown OCR status')
})
