export const ocrStatusLabels = {
  not_started: 'Ready for OCR',
  queued: 'OCR queued',
  processing: 'Recognizing text',
  completed: 'Text extracted',
  failed: 'OCR needs attention',
}

export function getOcrStatusLabel(status) {
  return Object.hasOwn(ocrStatusLabels, status) ? ocrStatusLabels[status] : 'Unknown OCR status'
}
