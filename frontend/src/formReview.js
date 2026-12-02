export const FORM_FIELD_LABELS = {
  full_name_kh: 'Full name · ឈ្មោះ',
  dob: 'Date of birth · ថ្ងៃខែឆ្នាំកំណើត',
  address: 'Address · អាសយដ្ឋាន',
}

const FIELD_KEYS = Object.keys(FORM_FIELD_LABELS)

export function confirmedFieldCount(fields) {
  return FIELD_KEYS.filter((key) => Boolean(fields[key]?.confirmed)).length
}

export function isFormVerified(fields) {
  return confirmedFieldCount(fields) === FIELD_KEYS.length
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
        { value: fields[key].value, confirmed: Boolean(fields[key].confirmed) },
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
  if (!field.page) return 'Locate this field on the original.'
  return `Page ${field.page}${field.confidence == null ? ' · PDF text' : ` · OCR score ${field.confidence}/100`}`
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
