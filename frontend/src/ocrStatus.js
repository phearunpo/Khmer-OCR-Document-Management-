export const ocrStatusLabels = {
  not_started: 'Ready for OCR',
  queued: 'OCR queued',
  processing: 'Recognizing text',
  completed: 'Text extracted',
  failed: 'OCR needs attention',
}

export const ocrStatusFilterOptions = [
  { value: 'all', label: 'All OCR states' },
  ...Object.entries(ocrStatusLabels).map(([value, label]) => ({ value, label })),
]

export function getOcrStatusLabel(status) {
  return Object.hasOwn(ocrStatusLabels, status) ? ocrStatusLabels[status] : 'Unknown OCR status'
}

export function isOcrStatusActive(status) {
  return status === 'queued' || status === 'processing'
}

export function isOcrStatusTerminal(status) {
  return status === 'completed' || status === 'failed'
}

export function canStartOcr(status) {
  return status === 'not_started' || isOcrStatusTerminal(status)
}
