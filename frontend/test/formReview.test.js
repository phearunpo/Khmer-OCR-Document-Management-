import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import {
  applyFieldEdit,
  bboxOverlayStyle,
  buildFormReviewPayload,
  confirmAllFields,
  confirmedFieldCount,
  confirmedFieldKeys,
  fieldMetaText,
  hasFieldChanges,
  isConflictError,
  isFormVerified,
  normalizeFormFields,
  resetFormFields,
  saveFormReviewLabel,
  saveFormReviewNotice,
  unconfirmedFieldCount,
  unconfirmedFieldKeys,
} from '../src/formReview.js'

function sampleFields(overrides = {}) {
  return {
    full_name_kh: {
      value: 'សុខ ដារ៉ា',
      recognized_value: 'សុខ ដារ៉ា',
      confirmed: true,
      confidence: 92.5,
      page: 1,
      bbox: [0.1, 0.2, 0.6, 0.25],
      ...overrides.full_name_kh,
    },
    sex: {
      value: 'ប្រុស',
      recognized_value: 'ប្រុស',
      confirmed: false,
      confidence: 88,
      page: 1,
      bbox: [0.1, 0.26, 0.3, 0.29],
      ...overrides.sex,
    },
    dob: {
      value: '2003-08-14',
      recognized_value: '១៤/០៨/២០០៣',
      confirmed: false,
      confidence: null,
      page: 1,
      bbox: [0.1, 0.3, 0.4, 0.35],
      ...overrides.dob,
    },
    id_number: {
      value: '012345678',
      recognized_value: '012345678',
      confirmed: false,
      confidence: 95,
      page: 1,
      bbox: [0.1, 0.36, 0.45, 0.4],
      ...overrides.id_number,
    },
    phone: {
      value: '012 345 678',
      recognized_value: '012 345 678',
      confirmed: false,
      confidence: 91,
      page: 1,
      bbox: [0.1, 0.42, 0.45, 0.46],
      ...overrides.phone,
    },
    address: {
      value: '',
      recognized_value: '',
      confirmed: false,
      confidence: null,
      page: null,
      bbox: null,
      ...overrides.address,
    },
  }
}

test('FormReview renders all six Khmer labels, confirmation count, metadata, bbox highlight, and escapes values', async () => {
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'silent' })
  try {
    const { default: FormReview } = await server.ssrLoadModule('/src/FormReview.jsx')
    const result = {
      form_revision: '11111111-1111-4111-8111-111111111111',
      analysis: {
        version: 1,
        page_count: 2,
        doc_type: 'admin_request_form',
        fields: sampleFields({
          full_name_kh: { value: 'សុខ <script>alert(1)</script>' },
        }),
      },
    }
    const html = renderToStaticMarkup(createElement(FormReview, {
      result,
      selectedDocument: { id: 7, name: 'request.pdf', type: 'PDF' },
      token: 'tok',
      requestApi: async () => ({}),
      downloadApi: async () => new Blob(),
      onSaved: () => {},
      onSessionExpired: () => {},
      disabled: false,
    }))
    assert.match(html, /Full name · ឈ្មោះ/)
    assert.match(html, /Gender · ភេទ/)
    assert.match(html, /Date of birth · ថ្ងៃខែឆ្នាំកំណើត/)
    assert.match(html, /National ID · អត្តសញ្ញាណប័ណ្ណ/)
    assert.match(html, /Phone · ទូរស័ព្ទ/)
    assert.match(html, /Address · អាសយដ្ឋាន/)
    assert.match(html, /1 of 6 confirmed/)
    assert.match(html, /Page 1 · OCR score 92\.5\/100/)
    assert.match(html, /Page 1 · PDF text · OCR: ១៤\/០៨\/២០០៣/)
    assert.match(html, /Locate this field on the original\./)
    assert.match(html, /Confirm value is blank/)
    assert.match(html, /Reset to OCR/)
    assert.match(html, /Confirm all/)
    assert.match(html, /Save review draft/)
    assert.match(html, /class="field-location"/)
    assert.match(html, /left:10%/)
    assert.match(html, /width:50%/)
    assert.match(html, /of 2/)
    assert.match(html, /&lt;script&gt;/)
    assert.doesNotMatch(html, /<script>/)
  } finally {
    await server.close()
  }
})

test('FormReview renders verified save label when all fields are confirmed and disables fieldset when busy', async () => {
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'silent' })
  try {
    const { default: FormReview } = await server.ssrLoadModule('/src/FormReview.jsx')
    const result = {
      form_revision: '22222222-2222-4222-8222-222222222222',
      analysis: {
        version: 1,
        page_count: 1,
        doc_type: 'admin_request_form',
        fields: sampleFields({
          full_name_kh: { confirmed: true, bbox: null, page: null },
          sex: { confirmed: true },
          dob: { confirmed: true },
          id_number: { confirmed: true },
          phone: { confirmed: true },
          address: { value: 'ភ្នំពេញ', confirmed: true },
        }),
      },
    }
    const html = renderToStaticMarkup(createElement(FormReview, {
      result,
      selectedDocument: { id: 8, name: 'scan.png', type: 'Image' },
      token: 'tok',
      requestApi: async () => ({}),
      downloadApi: async () => new Blob(),
      onSaved: () => {},
      onSessionExpired: () => {},
      disabled: true,
    }))
    assert.match(html, /6 of 6 confirmed/)
    assert.match(html, /Save verified form/)
    assert.match(html, /<fieldset disabled="" class="form-fields">/)
    assert.doesNotMatch(html, /class="field-location"/)
  } finally {
    await server.close()
  }
})

test('normalizeFormFields backfills missing keys for older 3-field analyses', () => {
  const normalized = normalizeFormFields({
    full_name_kh: { value: 'សុខ ដារា', recognized_value: 'សុខ ដារា', confirmed: true, confidence: 90, page: 1, bbox: null },
    dob: { value: '2003-08-14', recognized_value: '១៤/០៨/២០០៣', confirmed: false, confidence: null, page: 1, bbox: null },
    address: { value: 'ភ្នំពេញ', recognized_value: 'ភ្នំពេញ', confirmed: false, confidence: null, page: 1, bbox: null },
  })
  assert.equal(normalized.full_name_kh.value, 'សុខ ដារា')
  assert.equal(normalized.sex.value, '')
  assert.equal(normalized.id_number.value, '')
  assert.equal(normalized.phone.value, '')
  assert.equal(confirmedFieldCount(normalized), 1)
})

test('editing a field returns a new object and tracks confirmation counts accurately', () => {
  const original = sampleFields()
  assert.equal(confirmedFieldCount(original), 1)
  assert.equal(isFormVerified(original), false)

  const edited = applyFieldEdit(original, 'full_name_kh', { value: 'សុខ វិបុល', confirmed: false })
  assert.notEqual(edited, original)
  assert.equal(original.full_name_kh.confirmed, true)
  assert.equal(edited.full_name_kh.value, 'សុខ វិបុល')
  assert.equal(edited.full_name_kh.confirmed, false)
  assert.equal(confirmedFieldCount(edited), 0)

  let verified = edited
  for (const key of ['full_name_kh', 'sex', 'dob', 'id_number', 'phone', 'address']) {
    verified = applyFieldEdit(verified, key, { confirmed: true })
  }
  assert.equal(confirmedFieldCount(verified), 6)
  assert.equal(isFormVerified(verified), true)
})

test('buildFormReviewPayload sends only revision and field values/confirmations', () => {
  const fields = sampleFields()
  const payload = buildFormReviewPayload('33333333-3333-4333-8333-333333333333', fields)
  assert.deepEqual(payload, {
    revision: '33333333-3333-4333-8333-333333333333',
    fields: {
      full_name_kh: { value: 'សុខ ដារ៉ា', confirmed: true },
      sex: { value: 'ប្រុស', confirmed: false },
      dob: { value: '2003-08-14', confirmed: false },
      id_number: { value: '012345678', confirmed: false },
      phone: { value: '012 345 678', confirmed: false },
      address: { value: '', confirmed: false },
    },
  })
})

test('save button labels, notices, metadata text, bbox style, and conflict detection match UI states', () => {
  const draft = sampleFields()
  const verified = sampleFields({
    full_name_kh: { confirmed: true },
    sex: { confirmed: true },
    dob: { confirmed: true },
    id_number: { confirmed: true },
    phone: { confirmed: true },
    address: { confirmed: true },
  })

  assert.equal(saveFormReviewLabel({ saving: true, fields: verified }), 'Saving…')
  assert.equal(saveFormReviewLabel({ saving: false, fields: draft }), 'Save review draft')
  assert.equal(saveFormReviewLabel({ saving: false, fields: verified }), 'Save verified form')
  assert.equal(saveFormReviewNotice(draft), 'Review draft saved.')
  assert.equal(saveFormReviewNotice(verified), 'Verified form saved.')

  assert.equal(fieldMetaText(draft.full_name_kh), 'Page 1 · OCR score 92.5/100')
  assert.equal(fieldMetaText(draft.dob), 'Page 1 · PDF text · OCR: ១៤/០៨/២០០៣')
  assert.equal(fieldMetaText(draft.address), 'Locate this field on the original.')

  assert.deepEqual(bboxOverlayStyle([0.1, 0.25, 0.6, 0.5]), {
    left: '10%',
    top: '25%',
    width: '50%',
    height: '25%',
  })
  assert.deepEqual(bboxOverlayStyle([-0.2, 0.5, 1.5, 0.2]), {
    left: '0%',
    top: '50%',
    width: '100%',
    height: '0%',
  })
  assert.equal(bboxOverlayStyle(null), null)
  assert.equal(bboxOverlayStyle([0.1, 0.2]), null)
  assert.equal(bboxOverlayStyle([0.1, Number.NaN, 0.5, 0.5]), null)

  assert.equal(isConflictError('This form has changed. Refresh before saving your corrections.'), true)
  assert.equal(isConflictError('Network error'), false)
  assert.equal(isConflictError(''), false)
})

test('normalizeFormFields handles undefined input and applyFieldEdit preserves field metadata', () => {
  const empty = normalizeFormFields()
  assert.equal(confirmedFieldCount(empty), 0)
  assert.equal(unconfirmedFieldCount(empty), 6)
  assert.equal(empty.full_name_kh.value, '')
  assert.equal(empty.address.bbox, null)

  const initial = sampleFields()
  assert.equal(unconfirmedFieldCount(initial), 5)
  const updated = applyFieldEdit(initial, 'dob', { value: '2003-08-15', confirmed: true })
  assert.equal(unconfirmedFieldCount(updated), 4)
  assert.equal(updated.dob.recognized_value, '១៤/០៨/២០០៣')
  assert.equal(updated.dob.page, 1)
  assert.deepEqual(updated.dob.bbox, [0.1, 0.3, 0.4, 0.35])
  assert.equal(updated.dob.confirmed, true)
  assert.equal(hasFieldChanges(empty), false)
  assert.equal(hasFieldChanges(initial), true)
  assert.equal(hasFieldChanges(applyFieldEdit(empty, 'phone', { value: '012 345 678' })), true)

  const allConfirmed = confirmAllFields(initial)
  assert.equal(isFormVerified(allConfirmed), true)
  assert.equal(unconfirmedFieldCount(allConfirmed), 0)
  assert.equal(initial.address.confirmed, false)

  const reverted = resetFormFields(allConfirmed)
  assert.equal(confirmedFieldCount(reverted), 0)
  assert.equal(reverted.dob.value, '១៤/០៨/២០០៣')
  assert.equal(hasFieldChanges(reverted), false)
  assert.deepEqual(unconfirmedFieldKeys(initial), ['sex', 'dob', 'id_number', 'phone', 'address'])
  assert.deepEqual(unconfirmedFieldKeys(allConfirmed), [])
  assert.deepEqual(confirmedFieldKeys(initial), ['full_name_kh'])
  assert.deepEqual(confirmedFieldKeys(empty), [])
})
