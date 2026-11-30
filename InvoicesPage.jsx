import React, { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'
import SourceDownload from './SourceDownload'

const fields = {
  invoice_number: 'Invoice number', invoice_date: 'Issue date', supplier: 'Supplier',
  customer: 'Customer', subtotal: 'Subtotal', tax: 'Tax', total: 'Total', currency: 'Currency',
}
const lineFields = { description: 'Description', quantity: 'Quantity', unit_price: 'Unit price', amount: 'Amount' }
const blank = {
  name: '', purchase_order: '', end_date: '', document_id: '',
  data: { ...Object.fromEntries(Object.keys(fields).map(key => [key, ''])), line_items: [] },
}
const pageSize = 25

export default function InvoicesPage({ api, Pagination }) {
  const [page, setPage] = useState({ count: 0, results: [] })
  const [offset, setOffset] = useState(0)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(null)
  const [rowsOffset, setRowsOffset] = useState(0)
  const [documents, setDocuments] = useState([])
  const [sourceSearch, setSourceSearch] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ q: query, offset, limit: pageSize })
    api('/invoices/?' + params, { signal: controller.signal }).then(setPage).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [api, offset, query, version])

  async function open(invoice) {
    setError('')
    setBusy(true)
    try {
      const [record, sources] = await Promise.all([
        invoice ? api('/invoices/' + invoice.id + '/') : blank,
        api('/documents/?limit=100'),
      ])
      setDocuments(sources.results)
      setSourceSearch('')
      setDraft(record)
      setRowsOffset(0)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  function field(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }))
  }

  function dataField(key, value) {
    setDraft(previous => ({ ...previous, data: { ...previous.data, [key]: value } }))
  }

  async function findSources() {
    setError('')
    try {
      const params = new URLSearchParams({ q: sourceSearch.trim(), limit: 100 })
      setDocuments((await api('/documents/?' + params)).results)
    } catch (failure) {
      setError(failure.message)
    }
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(draft.id ? '/invoices/' + draft.id + '/' : '/invoices/', {
        method: draft.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      })
      setDraft(null)
      setOffset(0)
      setVersion(value => value + 1)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  async function remove() {
    setConfirm(false)
    setBusy(true)
    setError('')
    try {
      await api('/invoices/' + draft.id + '/', { method: 'DELETE' })
      setDraft(null)
      setOffset(0)
      setVersion(value => value + 1)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }

  return <section>
    <div className="section-head"><h2>Invoice register</h2>
      <button className="primary" disabled={busy} onClick={() => open(null)}><Plus size={16}/> Create invoice</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {draft ? <form className="invoice invoice-editor" onSubmit={save}>
      <h3>{draft.id ? 'Edit invoice' : 'New invoice'}</h3>
      <div className="fields">
        <label><span>Name</span><input maxLength={255} value={draft.name} onChange={event => field('name', event.target.value)}/></label>
        <label><span>Purchase order</span><input maxLength={100} value={draft.purchase_order} onChange={event => field('purchase_order', event.target.value)}/></label>
        <label><span>End date</span><input type="date" value={draft.end_date || ''} onChange={event => field('end_date', event.target.value)}/></label>
        <label><span>Source document</span><select aria-label="Source document" value={draft.document_id || ''} onChange={event => field('document_id', event.target.value)}>
          <option value="">None</option>
          {draft.document_id && !documents.some(item => item.id === draft.document_id) &&
            <option value={draft.document_id}>{draft.document_name || draft.document_id}</option>}
          {documents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {Object.entries(fields).map(([key, label]) => <label key={key}><span>{label}</span>
          <input maxLength={500} type={key === 'invoice_date' ? 'date' : 'text'} value={draft.data[key] || ''} onChange={event => dataField(key, event.target.value)}/>
        </label>)}
      </div>
      <div className="edit-actions">
        <input className="invoice-search" aria-label="Find a source document" placeholder="Find a source document" value={sourceSearch} onChange={event => setSourceSearch(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); findSources() } }}/>
        <button type="button" className="secondary" onClick={findSources}>Find source</button>
      </div>
      {draft.document_id && <p className="source-link"><SourceDownload id={draft.document_id} name={draft.document_name}>Download source document</SourceDownload></p>}
      <h4>Line items</h4>
      {!!draft.data.line_items.length && <div className="line-table"><table>
        <thead><tr>{Object.values(lineFields).map(label => <th key={label}>{label}</th>)}<th>Remove</th></tr></thead>
        <tbody>{draft.data.line_items.slice(rowsOffset, rowsOffset + pageSize).map((item, index) => {
          const position = rowsOffset + index
          return <tr key={position}>{Object.entries(lineFields).map(([key, label]) => <td key={key}>
            <input maxLength={500} aria-label={label + ' ' + (position + 1)} value={item[key] || ''} onChange={event => dataField('line_items',
              draft.data.line_items.map((row, i) => i === position ? { ...row, [key]: event.target.value } : row),
            )}/>
          </td>)}<td><button type="button" className="secondary" onClick={() => {
            dataField('line_items', draft.data.line_items.filter((_, i) => i !== position))
            if (draft.data.line_items.length === rowsOffset + 1) setRowsOffset(Math.max(0, rowsOffset - pageSize))
          }}>Remove</button></td></tr>
        })}</tbody>
      </table></div>}
      {draft.data.line_items.length > pageSize && <Pagination count={draft.data.line_items.length} offset={rowsOffset} size={pageSize} setOffset={setRowsOffset}/>}
      <button type="button" className="secondary" disabled={draft.data.line_items.length >= 10000} onClick={() => {
        const items = [...draft.data.line_items, Object.fromEntries(Object.keys(lineFields).map(key => [key, '']))]
        dataField('line_items', items)
        setRowsOffset(Math.floor((items.length - 1) / pageSize) * pageSize)
      }}>Add line item</button>
      {!!draft.issues?.length && <ul className="issues">{draft.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      <div className="edit-actions">
        {draft.id && <button type="button" className="secondary delete-document" disabled={busy} onClick={() => setConfirm(true)}>Delete invoice</button>}
        <button type="button" className="secondary" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
        <button className="primary" disabled={busy}>Save invoice</button>
      </div>
    </form> : <div className="document-panel">
      <form className="toolbar" onSubmit={event => { event.preventDefault(); setOffset(0); setQuery(search.trim()) }}>
        <input className="invoice-search" aria-label="Search invoices" placeholder="Search invoices" value={search} onChange={event => setSearch(event.target.value)}/>
        <button className="secondary">Search</button>
      </form>
      <div className="table-wrap"><table>
        <thead><tr><th>Name</th><th>Invoice number</th><th>PO</th><th>Issue date</th><th>End date</th><th>Source document</th><th>Total</th><th>Actions</th></tr></thead>
        <tbody>{page.results.map(item => <tr key={item.id}>
          <td>{item.name || item.data.invoice_number || 'Unnamed invoice'}</td><td>{item.data.invoice_number || '—'}</td>
          <td>{item.purchase_order || '—'}</td><td>{item.data.invoice_date || '—'}</td><td>{item.end_date || '—'}</td>
          <td>{item.document_id ? <SourceDownload id={item.document_id} name={item.document_name}>{item.document_name}</SourceDownload> : '—'}</td>
          <td>{[item.data.total, item.data.currency].filter(Boolean).join(' ') || '—'}</td>
          <td><button className="secondary" disabled={busy} onClick={() => open(item)}>Open</button></td>
        </tr>)}</tbody>
      </table></div>
      {!page.count && <p className="empty">No matching invoices.</p>}
      <Pagination count={page.count} offset={offset} size={pageSize} setOffset={setOffset}/>
    </div>}
    {confirm && <ConfirmDialog title="Delete invoice?" onCancel={() => setConfirm(false)} onConfirm={remove}>
      This permanently deletes the invoice record. Its source document remains available.
    </ConfirmDialog>}
  </section>
}
