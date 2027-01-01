import assert from 'node:assert/strict'
import test from 'node:test'
import { canStartOcr, getOcrStatusLabel, isOcrStatusActive, isOcrStatusTerminal, ocrStatusFilterOptions, ocrStatusLabels } from '../src/ocrStatus.js'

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

test('isOcrStatusActive identifies queued and processing states only', () => {
  assert.equal(isOcrStatusActive('queued'), true)
  assert.equal(isOcrStatusActive('processing'), true)
  assert.equal(isOcrStatusActive('not_started'), false)
  assert.equal(isOcrStatusActive('completed'), false)
  assert.equal(isOcrStatusActive('failed'), false)
  assert.equal(isOcrStatusActive(undefined), false)
})

test('isOcrStatusTerminal identifies completed and failed states only', () => {
  assert.equal(isOcrStatusTerminal('completed'), true)
  assert.equal(isOcrStatusTerminal('failed'), true)
  assert.equal(isOcrStatusTerminal('not_started'), false)
  assert.equal(isOcrStatusTerminal('queued'), false)
  assert.equal(isOcrStatusTerminal('processing'), false)
  assert.equal(isOcrStatusTerminal(null), false)
})

test('canStartOcr allows idle and terminal states and blocks active or unknown states', () => {
  assert.equal(canStartOcr('not_started'), true)
  assert.equal(canStartOcr('completed'), true)
  assert.equal(canStartOcr('failed'), true)
  assert.equal(canStartOcr('queued'), false)
  assert.equal(canStartOcr('processing'), false)
  assert.equal(canStartOcr('unknown'), false)
})
