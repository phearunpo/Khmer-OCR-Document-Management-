import assert from 'node:assert/strict'
import test from 'node:test'
import { DOCUMENT_FILTERS, buildDocumentQueryParams } from '../src/documentQuery.js'

test('buildDocumentQueryParams applies defaults, pagination, search, and sorting', () => {
  const defaults = buildDocumentQueryParams()
  assert.equal(defaults.toString(), 'sort=date&direction=desc')

  const paginated = buildDocumentQueryParams({
    page: 2,
    perPage: 25,
    search: 'សុខ ដារា',
    sortOrder: 'ocr_status-asc',
    ocrStatusFilter: 'completed',
  })
  assert.equal(paginated.get('page'), '2')
  assert.equal(paginated.get('per_page'), '25')
  assert.equal(paginated.get('search'), 'សុខ ដារា')
  assert.equal(paginated.get('sort'), 'ocr_status')
  assert.equal(paginated.get('direction'), 'asc')
  assert.equal(paginated.get('ocr_status'), 'completed')
})

test('buildDocumentQueryParams maps each filter tab to its corresponding API parameter', () => {
  assert.deepEqual(DOCUMENT_FILTERS, [
    'All documents',
    'PDFs',
    'Images',
    'Verified forms',
    'With notes',
    'Favorites',
    'Archived',
  ])

  const expectations = [
    ['PDFs', 'type', 'PDF'],
    ['Images', 'type', 'Image'],
    ['Verified forms', 'verified_forms', '1'],
    ['With notes', 'has_notes', '1'],
    ['Favorites', 'favorites', '1'],
    ['Archived', 'archived', '1'],
  ]

  for (const [activeFilter, key, expected] of expectations) {
    const params = buildDocumentQueryParams({ activeFilter })
    assert.equal(params.get(key), expected)
  }

  const allParams = buildDocumentQueryParams({ activeFilter: 'All documents', ocrStatusFilter: 'all' })
  assert.equal(allParams.has('type'), false)
  assert.equal(allParams.has('ocr_status'), false)
})
