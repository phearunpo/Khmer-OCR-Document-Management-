import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_DOCUMENT_SIZE,
  buildDownloadFilename,
  formatDocumentSize,
  getAllowedDocumentExtensions,
  getDocumentExtension,
  isSupportedDocumentExtension,
  validateDocumentFiles,
  validateDocumentRename,
} from '../src/documentFiles.js'

test('accepts supported document extensions case-insensitively', () => {
  const files = [
    { name: 'report.PDF', size: 1024 },
    { name: 'scan.png', size: 2048 },
    { name: 'photo.jpg', size: 4096 },
    { name: 'image.jpeg', size: 8192 },
  ]

  const result = validateDocumentFiles(files)

  assert.deepEqual(result.acceptedFiles, files)
  assert.deepEqual(result.errors, [])
})

test('accepts files at the maximum size and rejects larger files', () => {
  const files = [
    { name: 'within-limit.pdf', size: MAX_DOCUMENT_SIZE },
    { name: 'too-large.pdf', size: MAX_DOCUMENT_SIZE + 1 },
  ]

  const result = validateDocumentFiles(files)

  assert.deepEqual(result.acceptedFiles, [files[0]])
  assert.deepEqual(result.errors, [
    'too-large.pdf: files must be 10 MB or smaller.',
  ])
})

test('rejects empty documents while retaining nonempty selections', () => {
  const files = [
    { name: 'empty.pdf', size: 0 },
    { name: 'scan.png', size: 1 },
  ]

  assert.deepEqual(validateDocumentFiles(files), {
    acceptedFiles: [files[1]],
    errors: ['empty.pdf: empty files cannot be uploaded.'],
  })
})

test('reports unsupported files while retaining valid selections', () => {
  const files = [
    { name: 'notes.txt', size: 100 },
    { name: 'scan.png', size: 200 },
    { name: 'archive.pdf.exe', size: 300 },
  ]

  const result = validateDocumentFiles(files)

  assert.deepEqual(result.acceptedFiles, [files[1]])
  assert.deepEqual(result.errors, [
    'notes.txt: choose a PDF, PNG, or JPEG file.',
    'archive.pdf.exe: choose a PDF, PNG, or JPEG file.',
  ])
})

test('requires a filename extension even when the name matches a supported type', () => {
  const files = ['pdf', 'PNG', 'jpg', 'jpeg', 'scan.', '.pdf', 'scan.pdf'].map((name) => ({
    name,
    size: 100,
  }))
  const result = validateDocumentFiles(files)

  assert.deepEqual(result.acceptedFiles, [files[6]])
  assert.deepEqual(result.errors, files.slice(0, 6).map((file) => (
    `${file.name}: choose a PDF, PNG, or JPEG file.`
  )))
})

test('resolves allowed extensions for document mime types', () => {
  assert.deepEqual(getAllowedDocumentExtensions('application/pdf'), ['pdf'])
  assert.deepEqual(getAllowedDocumentExtensions('image/png'), ['png'])
  assert.deepEqual(getAllowedDocumentExtensions('image/jpeg'), ['jpg', 'jpeg'])
  assert.deepEqual(getAllowedDocumentExtensions('unknown/type'), [])
})

test('accepts document rename with matching extension case-insensitively', () => {
  assert.equal(validateDocumentRename('report.pdf', 'application/pdf'), null)
  assert.equal(validateDocumentRename('REPORT.PDF', 'application/pdf'), null)
  assert.equal(validateDocumentRename('scan.png', 'image/png'), null)
  assert.equal(validateDocumentRename('SCAN.PNG', 'image/png'), null)
  assert.equal(validateDocumentRename('photo.jpg', 'image/jpeg'), null)
  assert.equal(validateDocumentRename('photo.jpeg', 'image/jpeg'), null)
  assert.equal(validateDocumentRename('PHOTO.JPEG', 'image/jpeg'), null)
})

test('rejects document rename with mismatched or missing extensions', () => {
  assert.equal(
    validateDocumentRename('report.png', 'application/pdf'),
    'The name extension must match the document file type.',
  )
  assert.equal(
    validateDocumentRename('scan.pdf', 'image/png'),
    'The name extension must match the document file type.',
  )
  assert.equal(
    validateDocumentRename('photo', 'image/jpeg'),
    'The name extension must match the document file type.',
  )
  assert.equal(
    validateDocumentRename('doc.exe', 'application/pdf'),
    'The name extension must match the document file type.',
  )
  assert.equal(
    validateDocumentRename('.pdf', 'application/pdf'),
    'The name extension must match the document file type.',
  )
})

test('rejects document rename with empty name, slashes, or excessive length', () => {
  assert.equal(validateDocumentRename('', 'application/pdf'), 'Document name cannot be empty.')
  assert.equal(validateDocumentRename('   ', 'application/pdf'), 'Document name cannot be empty.')
  assert.equal(validateDocumentRename(null, 'application/pdf'), 'Document name cannot be empty.')
  assert.equal(
    validateDocumentRename('folder/file.pdf', 'application/pdf'),
    'Document name cannot contain slashes.',
  )
  assert.equal(
    validateDocumentRename('folder\\file.pdf', 'application/pdf'),
    'Document name cannot contain slashes.',
  )
  assert.equal(
    validateDocumentRename('bad\u0000name.pdf', 'application/pdf'),
    'Document name cannot contain control characters.',
  )
  assert.equal(
    validateDocumentRename('bad\nname.pdf', 'application/pdf'),
    'Document name cannot contain control characters.',
  )
  assert.equal(
    validateDocumentRename(`${'a'.repeat(252)}.pdf`, 'application/pdf'),
    'Document name cannot exceed 255 characters.',
  )
})

test('counts Unicode characters consistently when validating rename length', () => {
  assert.equal(validateDocumentRename('ឯកសារ.pdf', 'application/pdf'), null)
  assert.equal(validateDocumentRename(`${'📄'.repeat(251)}.pdf`, 'application/pdf'), null)
  assert.equal(
    validateDocumentRename(`${'📄'.repeat(252)}.pdf`, 'application/pdf'),
    'Document name cannot exceed 255 characters.',
  )
})

test('formats document byte sizes into readable units', () => {
  assert.equal(formatDocumentSize(-1), '0 B')
  assert.equal(formatDocumentSize(Number.NaN), '0 B')
  assert.equal(formatDocumentSize(Number.POSITIVE_INFINITY), '0 B')
  assert.equal(formatDocumentSize(0), '0 B')
  assert.equal(formatDocumentSize(512), '512 B')
  assert.equal(formatDocumentSize(1536), '1.5 KB')
  assert.equal(formatDocumentSize(2.5 * 1024 * 1024), '2.5 MB')
  assert.equal(formatDocumentSize(1.5 * 1024 * 1024 * 1024), '1.5 GB')
})

test('isSupportedDocumentExtension checks supported extensions case-insensitively and safely', () => {
  assert.equal(isSupportedDocumentExtension('report.pdf'), true)
  assert.equal(isSupportedDocumentExtension('SCAN.PNG'), true)
  assert.equal(isSupportedDocumentExtension('photo.JpEg'), true)
  assert.equal(isSupportedDocumentExtension('.pdf'), false)
  assert.equal(isSupportedDocumentExtension('notes.txt'), false)
  assert.equal(isSupportedDocumentExtension(''), false)
  assert.equal(isSupportedDocumentExtension(null), false)
})

test('getDocumentExtension extracts lowercase extensions and ignores dotfiles or invalid input', () => {
  assert.equal(getDocumentExtension('report.PDF'), 'pdf')
  assert.equal(getDocumentExtension('archive.tar.gz'), 'gz')
  assert.equal(getDocumentExtension('.gitignore'), '')
  assert.equal(getDocumentExtension('noext'), '')
  assert.equal(getDocumentExtension(undefined), '')
})

test('buildDownloadFilename strips file extension safely and handles edge cases', () => {
  assert.equal(buildDownloadFilename('report.pdf', '-ocr.txt'), 'report-ocr.txt')
  assert.equal(buildDownloadFilename('scan.v2.png', '-p1-t1.csv'), 'scan.v2-p1-t1.csv')
  assert.equal(buildDownloadFilename('noext', '-verified.json'), 'noext-verified.json')
  assert.equal(buildDownloadFilename('.hidden', '-ocr.txt'), '.hidden-ocr.txt')
  assert.equal(buildDownloadFilename('', '-ocr.txt'), 'document-ocr.txt')
  assert.equal(buildDownloadFilename(null, '-ocr.txt'), 'document-ocr.txt')
})

