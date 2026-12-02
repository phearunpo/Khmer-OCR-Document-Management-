import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import {
  applyFieldEdit,
  bboxOverlayStyle,
  buildFormReviewPayload,
  confirmedFieldCount,
  fieldMetaText,
  isConflictError,
  isFormVerified,
  saveFormReviewLabel,
  saveFormReviewNotice,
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
    dob: {
      value: '01/02/1995',
      recognized_value: '01/02/1995',
      confirmed: false,
      confidence: null,
      page: 1,
      bbox: [0.1, 0.3, 0.4, 0.35],
      ...overrides.dob,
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

test('FormReview renders Khmer labels, confirmation count, metadata, bbox highlight, and escapes values', async () => {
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
    assert.match(html, /Date of birth · ថ្ងៃខែឆ្នាំកំណើត/)
    assert.match(html, /Address · អាសយដ្ឋាន/)
    assert.match(html, /1 of 3 confirmed/)
    assert.match(html, /Page 1 · OCR score 92\.5\/100/)
    assert.match(html, /Page 1 · PDF text/)
    assert.match(html, /Locate this field on the original\./)
    assert.match(html, /Confirm value is blank/)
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
          dob: { confirmed: true },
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
    assert.match(html, /3 of 3 confirmed/)
    assert.match(html, /Save verified form/)
    assert.match(html, /<fieldset disabled="" class="form-fields">/)
    assert.doesNotMatch(html, /class="field-location"/)
  } finally {
    await server.close()
  }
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

  const verified = applyFieldEdit(
    applyFieldEdit(applyFieldEdit(edited, 'full_name_kh', { confirmed: true }), 'dob', { confirmed: true }),
    'address',
    { confirmed: true },
  )
  assert.equal(confirmedFieldCount(verified), 3)
  assert.equal(isFormVerified(verified), true)
})

test('buildFormReviewPayload sends only revision and field values/confirmations', () => {
  const fields = sampleFields()
  const payload = buildFormReviewPayload('33333333-3333-4333-8333-333333333333', fields)
  assert.deepEqual(payload, {
    revision: '33333333-3333-4333-8333-333333333333',
    fields: {
      full_name_kh: { value: 'សុខ ដារ៉ា', confirmed: true },
      dob: { value: '01/02/1995', confirmed: false },
      address: { value: '', confirmed: false },
    },
  })
})

test('save button labels, notices, metadata text, bbox style, and conflict detection match UI states', () => {
  const draft = sampleFields()
  const verified = sampleFields({
    full_name_kh: { confirmed: true },
    dob: { confirmed: true },
    address: { confirmed: true },
  })

  assert.equal(saveFormReviewLabel({ saving: true, fields: verified }), 'Saving…')
  assert.equal(saveFormReviewLabel({ saving: false, fields: draft }), 'Save review draft')
  assert.equal(saveFormReviewLabel({ saving: false, fields: verified }), 'Save verified form')
  assert.equal(saveFormReviewNotice(draft), 'Review draft saved.')
  assert.equal(saveFormReviewNotice(verified), 'Verified form saved.')

  assert.equal(fieldMetaText(draft.full_name_kh), 'Page 1 · OCR score 92.5/100')
  assert.equal(fieldMetaText(draft.dob), 'Page 1 · PDF text')
  assert.equal(fieldMetaText(draft.address), 'Locate this field on the original.')

  assert.deepEqual(bboxOverlayStyle([0.1, 0.25, 0.6, 0.5]), {
    left: '10%',
    top: '25%',
    width: '50%',
    height: '25%',
  })
  assert.equal(bboxOverlayStyle(null), null)

  assert.equal(isConflictError('This form has changed. Refresh before saving your corrections.'), true)
  assert.equal(isConflictError('Network error'), false)
  assert.equal(isConflictError(''), false)
})
