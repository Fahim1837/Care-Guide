import React, { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { api, request } from './api'
import ConfirmDialog from './ConfirmDialog'

const pageSize = 25
const empty = { name: '', email: '', phone: '', address: '' }

export default function ContactsPage({ directory, Pagination }) {
  const label = directory === 'customers' ? 'customer' : 'supplier'
  const path = '/' + directory + '/'
  const [page, setPage] = useState(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [version, setVersion] = useState(0)
  const [draft, setDraft] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ q: query, offset, limit: pageSize })
    api(path + '?' + params, { signal: controller.signal }).then(result => {
      if (offset && offset >= result.count) {
        setOffset(Math.max(0, Math.floor((result.count - 1) / pageSize) * pageSize))
      } else {
        setPage(result)
      }
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [path, query, offset, version])

  function open(record) {
    setError('')
    setNotice('')
    setDraft(record)
  }

  function field(key, value) {
    setDraft(record => ({ ...record, [key]: value }))
  }

  async function save(event) {
    event.preventDefault()
    const { id, ...data } = draft
    data.name = data.name.trim()
    if (!data.name) {
      setError('Enter a name.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api(id ? path + id + '/' : path, {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      setDraft(null)
      setNotice(id ? 'Record updated.' : 'Record created.')
      if (!id) {
        setSearch('')
        setQuery('')
        setOffset(0)
      }
      setVersion(value => value + 1)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    const { id } = confirmation
    setConfirmation(null)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await request(path + id + '/', { method: 'DELETE' })
      setNotice('Record deleted.')
      setVersion(value => value + 1)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <section>
    <div className="section-head">
      <h2>{label === 'customer' ? 'Customer directory' : 'Supplier directory'}</h2>
      {!draft && <button type="button" className="primary" disabled={busy} onClick={() => open(empty)}><Plus size={16}/> Add {label}</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {draft ? <form className="invoice invoice-editor" onSubmit={save}>
      <h3>{draft.id ? 'Edit' : 'New'} {label}</h3>
      <div className="fields">
        <label><span>Name</span><input required maxLength={255} value={draft.name} onChange={event => field('name', event.target.value)}/></label>
        <label><span>Email</span><input type="email" maxLength={254} value={draft.email} onChange={event => field('email', event.target.value)}/></label>
        <label><span>Phone</span><input type="tel" maxLength={50} value={draft.phone} onChange={event => field('phone', event.target.value)}/></label>
        <label><span>Address</span><textarea className="contact-address" rows={2} maxLength={1000} value={draft.address} onChange={event => field('address', event.target.value)}/></label>
      </div>
      <div className="edit-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => open(null)}>Cancel</button>
        <button className="primary" disabled={busy}>Save {label}</button>
      </div>
    </form> : <div className="document-panel">
      <form className="toolbar" onSubmit={event => {
        event.preventDefault()
        setOffset(0)
        setQuery(search.trim())
      }}>
        <input className="invoice-search" aria-label={'Search ' + directory} placeholder={'Search ' + directory} value={search} onChange={event => setSearch(event.target.value)}/>
        <button className="secondary">Search</button>
      </form>
      <div className="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Address</th><th>Actions</th></tr></thead>
        <tbody>{page?.results.map(record => <tr key={record.id}>
          <td>{record.name}</td><td>{record.email || '—'}</td><td>{record.phone || '—'}</td><td className="contact-address-cell">{record.address || '—'}</td>
          <td><div className="document-actions">
            <button type="button" className="secondary" aria-label={'Edit ' + record.name} disabled={busy} onClick={() => open(record)}>Edit</button>
            <button type="button" className="secondary delete-document" aria-label={'Delete ' + record.name} disabled={busy} onClick={() => setConfirmation(record)}>Delete</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>
      {!page && !error && <p className="empty" role="status">Loading {directory}…</p>}
      {page?.count === 0 && <p className="empty">{query ? 'No matching ' + directory + '.' : 'No ' + directory + ' yet.'}</p>}
      {!!page?.count && <Pagination count={page.count} offset={offset} size={pageSize} setOffset={setOffset}/>}
    </div>}
    {confirmation && <ConfirmDialog title={'Delete ' + label + '?'} onCancel={() => setConfirmation(null)} onConfirm={remove}>
      This permanently deletes {confirmation.name} from the directory.
    </ConfirmDialog>}
  </section>
}
