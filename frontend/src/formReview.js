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

export function confirmedFieldKeys(fields) {
  return FIELD_KEYS.filter((key) => Boolean(fields[key]?.confirmed))
}

export function unconfirmedFieldCount(fields) {
  return FORM_FIELD_COUNT - confirmedFieldCount(fields)
}

export function unconfirmedFieldKeys(fields) {
  return FIELD_KEYS.filter((key) => !fields[key]?.confirmed)
}

export function isFormVerified(fields) {
  return confirmedFieldCount(fields) === FORM_FIELD_COUNT
}

export function hasFieldChanges(fields) {
  return FIELD_KEYS.some((key) => (fields[key]?.value ?? '') !== (fields[key]?.recognized_value ?? ''))
}

export function applyFieldEdit(fields, key, patch) {
  return {
    ...fields,
    [key]: { ...fields[key], ...patch },
  }
}

export function confirmAllFields(fields) {
  return Object.fromEntries(
    FIELD_KEYS.map((key) => [key, { ...EMPTY_FIELD, ...(fields[key] ?? {}), confirmed: true }]),
  )
}

export function resetFormFields(fields) {
  return Object.fromEntries(
    FIELD_KEYS.map((key) => {
      const current = { ...EMPTY_FIELD, ...(fields[key] ?? {}) }
      return [key, { ...current, value: current.recognized_value, confirmed: false }]
    }),
  )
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
  if (!Array.isArray(bbox) || bbox.length < 4 || bbox.slice(0, 4).some((v) => !Number.isFinite(v))) {
    return null
  }
  const clamp = (value) => Math.max(0, Math.min(1, value))
  const left = clamp(bbox[0])
  const top = clamp(bbox[1])
  const right = Math.max(left, clamp(bbox[2]))
  const bottom = Math.max(top, clamp(bbox[3]))
  return {
    left: `${100 * left}%`,
    top: `${100 * top}%`,
    width: `${100 * (right - left)}%`,
    height: `${100 * (bottom - top)}%`,
  }
}

export function isConflictError(message) {
  return Boolean(message && message.includes('Refresh'))
}
