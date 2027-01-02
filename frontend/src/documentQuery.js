export const DOCUMENT_FILTERS = [
  'All documents',
  'PDFs',
  'Images',
  'Verified forms',
  'With notes',
  'Favorites',
  'Archived',
]

export function buildDocumentQueryParams({
  activeFilter = 'All documents',
  ocrStatusFilter = 'all',
  search = '',
  sortOrder = 'date-desc',
  page,
  perPage,
} = {}) {
  const params = new URLSearchParams()

  if (page != null) {
    params.set('page', String(page))
  }

  if (perPage != null) {
    params.set('per_page', String(perPage))
  }

  const [sort = 'date', direction = 'desc'] = String(sortOrder).split('-')
  params.set('sort', sort)
  params.set('direction', direction)

  if (search) {
    params.set('search', search)
  }

  if (activeFilter === 'PDFs') {
    params.set('type', 'PDF')
  } else if (activeFilter === 'Images') {
    params.set('type', 'Image')
  } else if (activeFilter === 'Verified forms') {
    params.set('verified_forms', '1')
  } else if (activeFilter === 'With notes') {
    params.set('has_notes', '1')
  } else if (activeFilter === 'Favorites') {
    params.set('favorites', '1')
  } else if (activeFilter === 'Archived') {
    params.set('archived', '1')
  }

  if (ocrStatusFilter && ocrStatusFilter !== 'all') {
    params.set('ocr_status', ocrStatusFilter)
  }

  return params
}
