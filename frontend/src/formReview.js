export const FORM_FIELD_LABELS = {
  full_name_kh: 'Full name · ឈ្មោះ',
  sex: 'Gender · ភេទ',
  dob: 'Date of birth · ថ្ងៃខែឆ្នាំកំណើត',
  id_number: 'National ID · អត្តសញ្ញាណប័ណ្ណ',
  phone: 'Phone · ទូរស័ព្ទ',
  address: 'Address · អាសយដ្ឋាន',
}

const FIELD_KEYS = Object.keys(FORM_FIELD_LABELS)
export const FORM_FIELD_COUNT = FIELD_KEYS.length

const EMPTY_FIELD = {
  value: '',
  recognized_value: '',
  confirmed: false,
  confidence: null,
  page: null,
  bbox: null,
}

export function normalizeFormFields(rawFields = {}) {
  return Object.fromEntries(
    FIELD_KEYS.map((key) => [key, { ...EMPTY_FIELD, ...(rawFields[key] ?? {}) }]),
  )
}

export function confirmedFieldCount(fields) {
  return FIELD_KEYS.filter((key) => Boolean(fields[key]?.confirmed)).length
}

export function isFormVerified(fields) {
  return confirmedFieldCount(fields) === FORM_FIELD_COUNT
}

export function applyFieldEdit(fields, key, patch) {
  return {
    ...fields,
    [key]: { ...fields[key], ...patch },
  }
}

export function buildFormReviewPayload(revision, fields) {
  return {
    revision,
    fields: Object.fromEntries(
      FIELD_KEYS.map((key) => [
        key,
        { value: fields[key]?.value ?? '', confirmed: Boolean(fields[key]?.confirmed) },
      ]),
    ),
  }
}

export function saveFormReviewLabel({ saving, fields }) {
  if (saving) return 'Saving…'
  return isFormVerified(fields) ? 'Save verified form' : 'Save review draft'
}

export function saveFormReviewNotice(fields) {
  return isFormVerified(fields) ? 'Verified form saved.' : 'Review draft saved.'
}

export function fieldMetaText(field) {
  const location = !field.page
    ? 'Locate this field on the original.'
    : `Page ${field.page}${field.confidence == null ? ' · PDF text' : ` · OCR score ${field.confidence}/100`}`
  if (field.recognized_value && field.recognized_value !== field.value) {
    return `${location} · OCR: ${field.recognized_value}`
  }
  return location
}

export function bboxOverlayStyle(bbox) {
  if (!bbox) return null
  return {
    left: `${100 * bbox[0]}%`,
    top: `${100 * bbox[1]}%`,
    width: `${100 * (bbox[2] - bbox[0])}%`,
    height: `${100 * (bbox[3] - bbox[1])}%`,
  }
}

export function isConflictError(message) {
  return Boolean(message && message.includes('Refresh'))
}
