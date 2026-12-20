import { useEffect, useRef, useState } from 'react'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  FORM_FIELD_COUNT,
  FORM_FIELD_LABELS,
  applyFieldEdit,
  bboxOverlayStyle,
  buildFormReviewPayload,
  confirmAllFields,
  confirmedFieldCount,
  fieldMetaText,
  hasFieldChanges,
  isConflictError,
  normalizeFormFields,
  resetFormFields,
  saveFormReviewLabel,
  saveFormReviewNotice,
} from './formReview.js'

function FormSource({ selectedDocument, token, downloadApi, page, bbox, onSessionExpired }) {
  const [image, setImage] = useState('')
  const [pdf, setPdf] = useState(null)
  const [sourceError, setSourceError] = useState('')
  const [renderedPage, setRenderedPage] = useState(0)
  const canvasHost = useRef(null)

  useEffect(() => {
    let active = true
    let url
    let task
    async function open() {
      try {
        const blob = await downloadApi(`/documents/${selectedDocument.id}/preview`, token)
        if (!active) return
        if (selectedDocument.type === 'PDF') {
          const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
          const data = await blob.arrayBuffer()
          if (!active) return
          GlobalWorkerOptions.workerSrc = pdfWorker
          task = getDocument({ data, isEvalSupported: false })
          const loaded = await task.promise
          if (active) setPdf(loaded)
        } else {
          url = URL.createObjectURL(blob)
          setImage(url)
        }
      } catch (error) {
        if (!active) return
        if (error.status === 401) onSessionExpired()
        else setSourceError('The source preview could not be opened.')
      }
    }
    open()
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
      if (task) void task.destroy()
    }
  }, [selectedDocument.id, selectedDocument.type, downloadApi, token, onSessionExpired])

  useEffect(() => {
    if (!pdf) return
    let active = true
    let render
    async function draw() {
      try {
        const source = await pdf.getPage(page)
        if (!active) return
        const base = source.getViewport({ scale: 1 })
        const viewport = source.getViewport({ scale: 1500 / Math.max(base.width, base.height) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        canvas.setAttribute('aria-label', `Original form page ${page}`)
        render = source.render({ canvas, viewport })
        await render.promise
        if (active) {
          canvasHost.current.replaceChildren(canvas)
          setRenderedPage(page)
          setSourceError('')
        }
      } catch {
        if (active) setSourceError('This source page could not be displayed.')
      }
    }
    draw()
    return () => { active = false; render?.cancel() }
  }, [pdf, page])

  const ready = image || renderedPage === page
  return <div className="form-source">
    {sourceError ? <p role="alert">{sourceError}</p> : !ready && <p role="status">Loading source page…</p>}
    <div className="form-source-sheet" hidden={!ready || Boolean(sourceError)}>
      {image && <img src={image} alt={selectedDocument.name} />}
      <div ref={canvasHost} />
      {bbox && <span className="field-location" aria-hidden="true" style={bboxOverlayStyle(bbox)} />}
    </div>
  </div>
}

export default function FormReview({ result, selectedDocument, token, requestApi, downloadApi, onSaved, onSessionExpired, disabled }) {
  const [initialFields] = useState(() => normalizeFormFields(result.analysis.fields))
  const [fields, setFields] = useState(initialFields)
  const [selected, setSelected] = useState('full_name_kh')
  const [page, setPage] = useState(fields.full_name_kh.page ?? 1)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const count = confirmedFieldCount(fields)
  const dirty = fields !== initialFields
  const pageCount = result.analysis.page_count

  function select(key) {
    setSelected(key)
    if (fields[key].page) setPage(fields[key].page)
  }

  function edit(key, patch) {
    setFields(current => applyFieldEdit(current, key, patch))
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      const response = await requestApi(`/documents/${selectedDocument.id}/ocr/form`, token, {
        method: 'PUT', body: JSON.stringify(buildFormReviewPayload(result.form_revision, fields)),
      })
      onSaved(response.data, saveFormReviewNotice(fields))
    } catch (failure) {
      if (failure.status === 401) onSessionExpired()
      else setError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  return <section className="form-review" aria-label="Form verification">
    <div>
      <header className="form-section-heading"><h3>Original form</h3>
        <label>Page <select aria-label="Source page" value={page} onChange={event => setPage(Number(event.target.value))}>
          {Array.from({ length: pageCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select> of {pageCount}</label>
      </header>
      <FormSource {...{ selectedDocument, token, downloadApi, page, onSessionExpired }}
        bbox={fields[selected].page === page ? fields[selected].bbox : null} />
    </div>
    <div>
      <header className="form-section-heading"><h3>Review fields</h3><span>{count} of {FORM_FIELD_COUNT} confirmed</span></header>
      <fieldset disabled={disabled || saving} className="form-fields">
        {Object.entries(FORM_FIELD_LABELS).map(([key, label]) => {
          const field = fields[key]
          return <div key={key} className={selected === key ? 'form-field selected' : 'form-field'} onFocus={() => select(key)}>
            <label htmlFor={`field-${key}`}>{label}</label>
            <textarea id={`field-${key}`} rows={key === 'address' ? 2 : 1} value={field.value}
              maxLength={2000} onChange={event => edit(key, { value: event.target.value, confirmed: false })} />
            <small>{fieldMetaText(field)}</small>
            <label className="field-confirm"><input type="checkbox" checked={field.confirmed}
              onChange={event => edit(key, { confirmed: event.target.checked })} /> Confirm value{field.value ? '' : ' is blank'}</label>
          </div>
        })}
        <div className="ocr-result-actions">
          {hasFieldChanges(fields) && (
            <button type="button" className="page-button" onClick={() => setFields(current => resetFormFields(current))}>
              Reset to OCR
            </button>
          )}
          {count < FORM_FIELD_COUNT && (
            <button type="button" className="page-button" onClick={() => setFields(current => confirmAllFields(current))}>
              Confirm all
            </button>
          )}
          <button type="button" className="upload-button" disabled={!dirty} onClick={save}>
            {saveFormReviewLabel({ saving, fields })}
          </button>
        </div>
      </fieldset>
      {error && <p role="alert">{error} {isConflictError(error) && <button type="button" className="page-button" onClick={async () => {
        try {
          const response = await requestApi(`/documents/${selectedDocument.id}/ocr`, token)
          onSaved(response.data, 'Loaded the latest result.')
        } catch (failure) {
          if (failure.status === 401) onSessionExpired()
          else setError(failure.message)
        }
      }}>Load latest result</button>}</p>}
    </div>
  </section>
}
