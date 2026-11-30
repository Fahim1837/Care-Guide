import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Select from 'react-select'
import {
  Archive, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, FileText,
  Files, GitCompareArrows, Layers3, Search, Settings, Trash2, Truck, UploadCloud, Users, X,
} from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'
import InvoicesPage from './InvoicesPage'
import ContactsPage from './ContactsPage'
import AuthWall from './AuthWall'
import { api, setToken } from './api'
import './style.css'

const fields = {
  invoice_number: 'Invoice number', invoice_date: 'Invoice date', supplier: 'Supplier', customer: 'Customer',
  subtotal: 'Subtotal', tax: 'Tax', total: 'Total', currency: 'Currency',
}
const lineFields = { description: 'Description', quantity: 'Quantity', unit_price: 'Unit price', amount: 'Amount' }
const tabs = { '': 'All documents', processing: 'Processing', completed: 'Completed', failed: 'Failed' }
const searchModes = [
  { value: 'keyword', label: 'Keyword' },
  { value: 'semantic', label: 'Semantic' },
]
const formats = [
  { value: '', label: 'All formats' },
  ...['pdf', 'jpg', 'jpeg', 'png', 'tiff', 'tif', 'xlsx', 'xls', 'csv'].map(value => ({
    value, label: value.toUpperCase(),
  })),
]
const pageSizes = [10, 25, 50, 100].map(value => ({ value, label: String(value) }))
const invoicePage = 10
const blankItem = { description: '', quantity: '', unit_price: '', amount: '' }
const emptyPage = { results: [], count: 0, status_counts: { '': 0, processing: 0, completed: 0, failed: 0 } }
const modes = { light: 'Light', dark: 'Dark' }
const themes = { green: 'Green', blue: 'Blue', grey: 'Grey', orange: 'Orange' }
const preferenceKey = 'ledger-intake.appearance'

function readAppearance() {
  try {
    const stored = JSON.parse(localStorage.getItem(preferenceKey))
    return {
      mode: Object.hasOwn(modes, stored?.mode) ? stored.mode : 'light',
      theme: Object.hasOwn(themes, stored?.theme) ? stored.theme : 'green',
    }
  } catch {
    return { mode: 'light', theme: 'green' }
  }
}

function applyAppearance({ mode, theme }) {
  document.documentElement.dataset.mode = mode
  document.documentElement.dataset.theme = theme
}

const initialAppearance = readAppearance()
applyAppearance(initialAppearance)

function AppearanceSettings() {
  const [appearance, setAppearance] = useState(initialAppearance)

  function select(key, value) {
    const next = { ...appearance, [key]: value }
    setAppearance(next)
    applyAppearance(next)
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next))
    } catch {
      // The current session still uses the selected appearance.
    }
  }

  return <>
    <button type="button" className="icon settings-trigger" aria-label="Appearance settings" popoverTarget="appearance-settings">
      <Settings size={19}/>
    </button>
    <section id="appearance-settings" className="settings-panel" popover="auto" aria-label="Appearance settings">
      <h2>Appearance</h2>
      <fieldset>
        <legend>Mode</legend>
        <div className="settings-options">
          {Object.entries(modes).map(([value, label]) => <label key={value}>
            <input type="radio" name="mode" checked={appearance.mode === value} onChange={() => select('mode', value)}/>
            <span>{label}</span>
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>Theme</legend>
        <div className="settings-options">
          {Object.entries(themes).map(([value, label]) => <label key={value}>
            <input type="radio" name="theme" checked={appearance.theme === value} onChange={() => select('theme', value)}/>
            <span><i className="theme-swatch" data-swatch={value} aria-hidden="true"/>{label}</span>
          </label>)}
        </div>
      </fieldset>
    </section>
  </>
}

function Status({ status }) {
  const Icon = status === 'completed' ? Check : status === 'failed' ? CircleAlert : Clock3
  return <span className={'status ' + status}><Icon size={14}/>{status}</span>
}

function Pagination({ offset, size, count, setOffset }) {
  return <div className="pagination">
    <span>{count ? offset + 1 : 0}–{Math.min(offset + size, count)} of {count.toLocaleString()}</span>
    <div>
      <button type="button" className="icon" aria-label="Previous page" disabled={!offset} onClick={() => setOffset(offset - size)}><ChevronLeft size={18}/></button>
      <button type="button" className="icon" aria-label="Next page" disabled={offset + size >= count} onClick={() => setOffset(offset + size)}><ChevronRight size={18}/></button>
    </div>
  </div>
}

function Invoice({ invoice, onSave, onOpen }) {
  const [lineOffset, setLineOffset] = useState(0)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function editField(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }))
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/invoices/' + invoice.id + '/', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: draft, revision: invoice.revision }),
      })
      setDraft(null)
      await onSave()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const data = draft || invoice.data
  return <article className="invoice">
    <header className="invoice-head">
      <div><h3>{invoice.data.invoice_number || 'Unidentified invoice'}</h3><span className="muted">{invoice.source}</span></div>
      <span className={'flag ' + (invoice.review ? 'warn' : 'good')}>{invoice.review ? 'Review required' : 'Validated'}</span>
    </header>
    <form onSubmit={save}>
      <div className="fields">
        {Object.entries(fields).map(([key, label]) => <label key={key}>
          <span>{label}</span>
          {draft ? <input value={data[key] ?? ''} onChange={event => editField(key, event.target.value)}/> : <strong>{data[key] || '—'}</strong>}
        </label>)}
      </div>
      <h4>Line items</h4>
      {data.line_items.length ? <div className="line-table"><table>
        <thead><tr>{Object.values(lineFields).map(label => <th key={label}>{label}</th>)}{draft && <th>Remove</th>}</tr></thead>
        <tbody>{data.line_items.slice(lineOffset, lineOffset + 25).map((item, position) => {
          const index = lineOffset + position
          return <tr key={index}>
          {Object.keys(lineFields).map(key => <td key={key}>{draft ? <input aria-label={lineFields[key] + ' ' + (index + 1)} value={item[key] ?? ''} onChange={event => editField('line_items', data.line_items.map((entry, position) => position === index ? { ...entry, [key]: event.target.value } : entry))}/> : item[key] || '—'}</td>)}
          {draft && <td><button className="icon" type="button" aria-label={'Remove line ' + (index + 1)} onClick={() => {
            editField('line_items', data.line_items.filter((_, position) => position !== index))
            if (data.line_items.length === lineOffset + 1) setLineOffset(Math.max(0, lineOffset - 25))
          }}><X size={16}/></button></td>}
        </tr>})}</tbody>
      </table></div> : <p className="muted">No line items extracted.</p>}
      {(data.line_items.length > 25 || lineOffset > 0) && <Pagination count={data.line_items.length} offset={lineOffset} size={25} setOffset={setLineOffset}/>}
      {draft ? <div className="edit-actions">
        <button className="secondary" type="button" onClick={() => editField('line_items', [...data.line_items, blankItem])}>Add line</button>
        <button className="secondary" type="button" onClick={() => { setDraft(null); setLineOffset(0); setError('') }}>Cancel</button>
        <button className="primary" disabled={busy}>Save corrections</button>
      </div> : <button className="secondary edit" type="button" onClick={() => setDraft(invoice.data)}>Edit invoice</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
    {!!invoice.issues.length && <div className="issues"><strong><CircleAlert size={16}/> Validation issues</strong>
      <ul>{invoice.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
    {!!invoice.comparisons.length && <section className="comparisons">
      <h4><GitCompareArrows size={17}/> Cross-verification</h4>
      {invoice.comparisons.map(item => <div key={item.invoice_id} className="comparison">
        <button className="link" onClick={() => onOpen(item.document_id)}>{item.name}</button>
        <span className={'flag ' + (item.status === 'match' ? 'good' : 'warn')}>{item.status}</span>
        <small>{item.type} · {item.source}{item.fields.length ? ' · ' + item.fields.map(field => fields[field] || 'Line items').join(', ') : ''}</small>
      </div>)}
    </section>}
  </article>
}

function Details({ id, onClose, onOpen, onChanged }) {
  const [document, setDocument] = useState(null)
  const [offset, setOffset] = useState(0)
  const [source, setSource] = useState(null)
  const [position, setPosition] = useState(1)
  const [error, setError] = useState('')
  const dialog = useRef(null)
  const backdropPressed = useRef(false)

  const load = useCallback(async (signal) => {
    try {
      setDocument(await api('/documents/' + id + '/?offset=' + offset, { signal }))
    } catch (failure) {
      if (!signal?.aborted) setError(failure.message)
    }
  }, [id, offset])

  useEffect(() => { dialog.current.showModal() }, [])
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])
  useEffect(() => {
    if (!document || !['queued', 'processing'].includes(document.status)) return
    const interval = setInterval(() => load(), 1600)
    return () => clearInterval(interval)
  }, [document?.status, load])

  async function retry() {
    try {
      await api('/documents/' + id + '/retry/', { method: 'POST' })
      await load()
      onChanged()
    } catch (failure) { setError(failure.message) }
  }

  async function readSource(event) {
    event.preventDefault()
    setError('')
    try { setSource(await api('/documents/' + id + '/?source=' + position)) }
    catch (failure) { setError(failure.message) }
  }

  async function close(event) {
    event.preventDefault()
    const drawer = dialog.current
    if (drawer.dataset.closing) return
    drawer.dataset.closing = 'true'
    await Promise.allSettled(drawer.getAnimations().map(animation => animation.finished))
    if (!drawer.isConnected) return
    drawer.close()
    onClose()
  }

  function isBackdrop(event) {
    if (event.target !== event.currentTarget) return false
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  }

  return <dialog
    ref={dialog}
    onCancel={close}
    onPointerDown={event => { backdropPressed.current = isBackdrop(event) }}
    onClick={event => {
      if (backdropPressed.current && isBackdrop(event)) close(event)
      backdropPressed.current = false
    }}
  >
    <header className="drawer-head">
      <div><span className="eyebrow">DOCUMENT DETAILS</span><h2>{document?.name || 'Loading document'}</h2></div>
      <button className="icon drawer-action drawer-close" onClick={close} aria-label="Close details"><X size={24}/></button>
    </header>
    <div className="drawer-body">
      {error && <p className="error" role="alert">{error}</p>}
      {document && <>
        <div className="detail-meta"><Status status={document.status}/><span>{document.progress}% processed</span><span>Attempt {document.attempt}</span></div>
        {document.error && <p className="error">{document.error}</p>}
        {document.status === 'failed' && <button className="secondary" onClick={retry}>Retry processing</button>}
        {document.source_count > 0 && <details className="source">
          <summary>Extracted source text · {document.source_count.toLocaleString()} entries</summary>
          <form onSubmit={readSource}><label>Source position <input type="number" required min="1" max={document.source_count} value={position} onChange={event => setPosition(event.target.value)}/></label><button className="secondary">Read source</button></form>
          {source && <><strong>{source.label}</strong><pre>{source.text}</pre></>}
        </details>}
        {!!document.invoice_count && <>
          {document.invoices.map(invoice => <Invoice key={invoice.id} invoice={invoice} onSave={() => load()} onOpen={onOpen}/>)}
          <Pagination offset={offset} count={document.invoice_count} size={invoicePage} setOffset={setOffset}/>
        </>}
        <details className="source"><summary>Processing history</summary><ul>
          {document.events.map((event, index) => <li key={index}>{new Date(event.created).toLocaleString()} · {event.kind}{event.details.mode ? ' (' + event.details.mode + ')' : ''}{event.message ? ' · ' + event.message : ''}</li>)}
        </ul></details>
      </>}
    </div>
  </dialog>
}

function App() {
  const [route, setRoute] = useState(location.hash)
  const [pageSize, setPageSize] = useState(10)
  const [allCount, setAllCount] = useState(0)
  const [confirmation, setConfirmation] = useState(null)
  const [jobId, setJobId] = useState(null)
  const invoiceRoute = route === '#invoices'
  const directory = ['#customers', '#suppliers'].includes(route) ? route.slice(1) : ''
  const documentRoute = !invoiceRoute && !directory
  const title = directory ? (directory === 'customers' ? 'Customers' : 'Suppliers') : invoiceRoute ? 'Invoices' : 'Document intake'
  const description = directory ? 'Manage contact information for your ' + directory + '.'
    : invoiceRoute ? 'Review and maintain your invoice records.' : 'Upload, verify, and review your invoice data.'

  useEffect(() => {
    const navigate = () => setRoute(location.hash)
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const [page, setPage] = useState(emptyPage)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('keyword')
  const [status, setStatus] = useState('')
  const [kind, setKind] = useState('')
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(null)
  const [marked, setMarked] = useState(new Set())
  const [submitting, setSubmitting] = useState(false)
  const deleting = submitting || Boolean(jobId)
  const [files, setFiles] = useState([])
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const input = useRef(null)
  const deletable = page.results.filter(document => !['queued', 'processing'].includes(document.status))
  const allMarked = deletable.length > 0 && (allCount > 0 || deletable.every(document => marked.has(document.id)))

  function mark(ids, checked) {
    if (allCount) setAllCount(0)
    setMarked(previous => {
      const next = new Set(previous)
      ids.forEach(id => checked ? next.add(id) : next.delete(id))
      return next
    })
  }

  function requestDeletion(ids) {
    if (ids?.length > 100) {
      setError('Select at most 100 individual documents, or use Select all matching.')
      return
    }
    const count = ids ? ids.length : allCount
    if (count) setConfirmation({ count, ids, filters: { q: query, mode, status, kind } })
  }

  async function removeDocuments() {
    const { ids, count, filters } = confirmation
    setConfirmation(null)
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const single = ids?.length === 1
      const result = await api(single ? '/documents/' + ids[0] + '/' : '/documents/bulk-delete/', single ? {
        method: 'DELETE',
      } : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids ? { ids } : { all: true, count, filters }),
      })
      setMarked(new Set())
      setAllCount(0)
      setNotice('Deletion queued.')
      setJobId(result.id)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSubmitting(false)
    }
  }

  const refresh = useCallback(async (signal) => {
    try {
      const params = new URLSearchParams({ q: query, mode, status, kind, offset, limit: pageSize })
      const result = await api('/documents/?' + params, { signal })
      if (!signal?.aborted) setPage(result)
    } catch (failure) {
      if (!signal?.aborted) setError(failure.message)
    }
  }, [query, mode, status, kind, offset, pageSize])

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    const timer = setInterval(() => refresh(controller.signal), 3500)
    return () => { controller.abort(); clearInterval(timer) }
  }, [refresh])

  useEffect(() => {
    setMarked(new Set())
    setAllCount(0)
  }, [query, mode, status, kind])

  useEffect(() => {
    if (!jobId) return
    const controller = new AbortController()
    let timer
    async function checkJob() {
      try {
        const job = await api('/document-deletions/' + jobId + '/', { signal: controller.signal })
        if (controller.signal.aborted) return
        if (job.status === 'completed' || job.status === 'failed') {
          if (job.status === 'failed') {
            setNotice('')
            setError(job.error)
          } else {
            let message = job.deleted + (job.deleted === 1 ? ' document deleted.' : ' documents deleted.')
            if (job.skipped) message += ' ' + job.skipped + ' skipped.'
            setNotice(message)
            if (job.cleanup_failures) setError('Some uploaded files could not be removed from storage.')
          }
          await refresh(controller.signal)
          if (controller.signal.aborted) return
          setJobId(null)
          setOffset(0)
          return
        }
      } catch (failure) {
        if (controller.signal.aborted) return
        setError(failure.message)
      }
      timer = setTimeout(checkJob, 1000)
    }
    checkJob()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [jobId, refresh])

  async function upload() {
    if (!files.length) return
    const form = new FormData()
    files.forEach(file => form.append('files', file))
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api('/documents/', { method: 'POST', body: form })
      setNotice(result.results.length + (result.results.length === 1 ? ' document added.' : ' documents added.'))
      setFiles([])
      setStatus('')
      setKind('')
      setOffset(0)
      setQuery('')
      setSearch('')
      await refresh()
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <div className="shell">
    <aside className="rail">
      <div className="brand"><span className="brand-icon"><Layers3 size={23}/></span><div>Ledger Intake<small>Document intelligence</small></div></div>
      <nav aria-label="Workspace">
        <span className="eyebrow">WORKSPACE</span>
        <a href="#documents" className={documentRoute ? 'active' : undefined}><Files size={19}/> Documents</a>
        <a href="#invoices" className={invoiceRoute ? 'active' : undefined}><FileText size={19}/> Invoices</a>
        <a href="#customers" className={directory === 'customers' ? 'active' : undefined}><Users size={19}/> Customers</a>
        <a href="#suppliers" className={directory === 'suppliers' ? 'active' : undefined}><Truck size={19}/> Suppliers</a>
      </nav>
      <div className="rail-footer"><Archive size={16}/> Invoice workspace</div>
    </aside>
    <main>
      <header className="page-head">
        <div><span className="eyebrow">FINANCE WORKSPACE</span><h1>{title}</h1><p>{description}</p></div>
        <AppearanceSettings/>
        <button className="secondary" onClick={() => setToken(null)}>Sign out</button>
      </header>
      {directory ? <ContactsPage key={directory} directory={directory} Pagination={Pagination}/> : invoiceRoute ? <InvoicesPage api={api} Pagination={Pagination}/> : <>
      <div className="stats">
        {[[Files, '', 'Documents'], [Clock3, 'processing', 'Processing'], [Check, 'completed', 'Completed'], [CircleAlert, 'failed', 'Failed']].map(([Icon, key, label]) =>
          <button key={key} className="stat" onClick={() => { setStatus(key); setOffset(0) }}><span className={'stat-icon ' + key}><Icon size={19}/></span><span><small>{label}</small><strong>{(page.status_counts?.[key] || 0).toLocaleString()}</strong></span></button>
        )}
      </div>
      <section className="upload-panel" aria-label="Upload documents">
        <div className={'dropzone' + (dragging ? ' dragging' : '')}
          onDragOver={event => { event.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); setFiles([...event.dataTransfer.files]) }}>
          <span className="upload-icon"><UploadCloud size={27}/></span>
          <div><h2>Upload documents</h2><p>Drop files here or browse. PDF, images, Excel, and CSV.</p></div>
          <input ref={input} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.xlsx,.xls,.csv" hidden onChange={event => { setFiles([...event.target.files]); event.target.value = '' }}/>
          <button className="primary" onClick={() => input.current.click()}>Browse files</button>
        </div>
        {!!files.length && <div className="selected-files">
          <ul>{files.map((file, index) => <li key={file.name + index}>{file.name}<button className="icon" aria-label={'Remove ' + file.name} onClick={() => setFiles(files.filter((_, position) => position !== index))}><X size={15}/></button></li>)}</ul>
          <button disabled={busy} className="primary" onClick={upload}>{busy ? 'Uploading…' : 'Upload ' + files.length}</button>
        </div>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <section id="documents">
        <header className="section-head"><h2>Documents</h2><span>{page.count.toLocaleString()} results</span></header>
        <div className="document-panel">
          {(allCount > 0 || marked.size > 0) && <div className="selection-bar">
            <strong>{allCount || marked.size} selected</strong>
            {!allCount && allMarked && page.deletable_count > marked.size &&
              <button className="secondary" disabled={deleting} onClick={() => setAllCount(page.deletable_count)}>
                Select all {page.deletable_count.toLocaleString()} matching
              </button>}
            <button className="secondary" disabled={deleting} onClick={() => { setMarked(new Set()); setAllCount(0) }}>Clear selection</button>
            <button className="secondary delete-document" disabled={deleting} onClick={() => requestDeletion(allCount ? null : [...marked])}>{allCount ? 'Delete all matching' : 'Delete selected'}</button>
          </div>}
          <div className="toolbar">
            <div className="tabs" aria-label="Processing status">{Object.entries(tabs).map(([key, label]) => <button key={key} aria-pressed={status === key} onClick={() => { setStatus(key); setOffset(0) }}>{label}</button>)}</div>
            <form className="search" onSubmit={event => { event.preventDefault(); setQuery(search.trim()); setOffset(0) }}>
              <label><Search size={17}/><input aria-label="Search documents" placeholder="Search invoices…" value={search} onChange={event => { setSearch(event.target.value); if (!event.target.value) { setQuery(''); setOffset(0) } }}/></label>
              <Select
                aria-label="Search mode"
                className="toolbar-select search-mode-select"
                classNamePrefix="toolbar-select"
                options={searchModes}
                value={searchModes.find(option => option.value === mode)}
                onChange={option => { setMode(option.value); setOffset(0) }}
                isSearchable={false}
                menuPlacement="auto"
                unstyled
              />
              <button className="secondary">Search</button>
            </form>
            <Select
              aria-label="File type"
              className="toolbar-select format-select"
              classNamePrefix="toolbar-select"
              options={formats}
              value={formats.find(option => option.value === kind)}
              onChange={option => { setKind(option.value); setOffset(0) }}
              isSearchable={false}
              menuPlacement="auto"
              unstyled
            />
          </div>
          {page.results.length ? <div className="table-wrap"><table className="documents-table">
            <thead><tr><th className="document-check"><input type="checkbox" aria-label="Select all deletable documents on this page" checked={allMarked} disabled={!deletable.length || deleting} onChange={event => mark(deletable.map(document => document.id), event.target.checked)}/></th><th>Document</th><th>Status</th><th>Invoices</th><th>Added</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>{page.results.map(document => <tr key={document.id}>
              <td className="document-check"><input type="checkbox" aria-label={'Select ' + document.name} checked={marked.has(document.id) || Boolean(allCount && deletable.includes(document))} disabled={deleting || ['queued', 'processing'].includes(document.status)} onChange={event => mark([document.id], event.target.checked)}/></td>
              <td><button className="document-name" onClick={() => setSelected(document.id)}><span className={'file-icon ' + document.kind}><FileText size={19}/></span><span>{document.name}<small>{document.kind.toUpperCase()}</small></span></button></td>
              <td><Status status={document.status}/>{document.status === 'processing' && <small className="progress-text">{document.progress}%</small>}</td>
              <td>{document.invoice_count ?? '—'}</td>
              <td>{new Date(document.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
              <td><div className="document-actions">
                <button className="icon drawer-action" aria-label={'Open ' + document.name} onClick={() => setSelected(document.id)}><ArrowUpRight size={18}/></button>
                <button className="icon delete-document" aria-label={'Delete ' + document.name} disabled={deleting || ['queued', 'processing'].includes(document.status)} onClick={() => requestDeletion([document.id])}><Trash2 size={16}/></button>
              </div></td>
            </tr>)}</tbody>
          </table></div> : <div className="empty"><FileText size={31}/><strong>{query ? 'No matching documents' : 'No documents to show'}</strong><span>{query ? 'Try a different search or filter.' : 'Upload a file to start processing invoices.'}</span></div>}
          <div className="document-pagination">
            <span>Rows per page</span>
            <Select aria-label="Rows per page" className="toolbar-select page-size-select" classNamePrefix="toolbar-select"
              options={pageSizes} value={pageSizes.find(option => option.value === pageSize)}
              onChange={option => { setPageSize(option.value); setOffset(0) }} isSearchable={false} menuPlacement="top" unstyled/>
            <Pagination offset={offset} count={page.count} size={pageSize} setOffset={setOffset}/>
          </div>
        </div>
      </section>
      </>}
    </main>
    {confirmation && <ConfirmDialog title="Delete documents?" onCancel={() => setConfirmation(null)} onConfirm={removeDocuments}>
      Permanently delete {confirmation.count} {confirmation.count === 1 ? 'document' : 'documents'} and associated records?
    </ConfirmDialog>}
    {documentRoute && selected && <Details key={selected} id={selected} onClose={() => setSelected(null)} onOpen={setSelected} onChanged={() => refresh()}/>}
  </div>
}

createRoot(document.getElementById('root')).render(<AuthWall><App/></AuthWall>)
