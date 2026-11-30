import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { invoiceEditPath, invoicePreviewPath, routes } from '@/lib/routes'
import InvoiceDownload from './InvoiceDownload'
import { invoiceError, type InvoiceDeletion, type InvoiceSummary } from './invoicesServices'
import { useDeleteInvoices, useInvoices } from './useInvoices'

const pageSize = 25
const maxOffset = 100_000
const cell = 'px-4 py-3'

function invoiceName(invoice: InvoiceSummary) {
  return invoice.name || invoice.data.invoice_number || 'Unnamed invoice'
}

export default function Invoice() {
  const [search, setSearch] = useState('')
  const [q, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [confirmation, setConfirmation] = useState<{ request: InvoiceDeletion; label: string }>()
  const [removed, setRemoved] = useState('')
  const location = useLocation()
  const saved = (location.state as { invoiceNotice?: string } | null)?.invoiceNotice
  const invoices = useInvoices({ q, offset, limit: pageSize })
  const deletion = useDeleteInvoices()
  const page = invoices.data?.results ?? []
  const count = invoices.data?.count ?? 0
  const selectedIds = page.filter(({ id }) => selection.includes(id)).map(({ id }) => id)
  const allSelected = page.length > 0 && page.length === selectedIds.length

  function changePage(next: number) {
    setOffset(next)
    setSelection([])
  }

  async function confirmDelete() {
    if (!confirmation || deletion.isPending) return
    const { request } = confirmation
    const ids = 'ids' in request ? request.ids : [request.id]
    const nextCount = Math.max(0, count - ids.length)
    try {
      await deletion.mutateAsync(request)
    } catch {
      return
    }
    setConfirmation(undefined)
    setSelection((previous) => previous.filter((id) => !ids.includes(id)))
    if (offset >= nextCount && offset > 0) {
      changePage(Math.max(0, Math.floor((nextCount - 1) / pageSize) * pageSize))
    }
    setRemoved(ids.length === 1 ? 'Invoice deleted.' : `${ids.length} invoices deleted.`)
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Invoices</h1>
        <Button size="lg" nativeButton={false} role="link" render={<Link to={routes.invoiceNew} />}>
          <Plus aria-hidden="true" /> Create invoice
        </Button>
      </div>
      {(removed || saved) && <p role="status" className="text-sm font-medium text-primary">{removed || saved}</p>}
      <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <form className="flex w-full gap-2 sm:max-w-sm" onSubmit={(event) => {
            event.preventDefault()
            setQuery(search.trim())
            changePage(0)
          }}>
            <Input type="search" aria-label="Search invoices" placeholder="Search invoices" value={search}
              maxLength={200} onChange={(event) => setSearch(event.target.value)} />
            <Button type="submit" variant="outline"><Search aria-hidden="true" /> Search</Button>
          </form>
          {selectedIds.length > 0 && (
            <Button variant="destructive" onClick={() => {
              deletion.reset()
              setConfirmation({ request: { ids: selectedIds }, label: `Delete ${selectedIds.length} selected invoices?` })
            }}>
              <Trash2 aria-hidden="true" /> Delete selected ({selectedIds.length})
            </Button>
          )}
        </div>
        {invoices.isPending && <p role="status" className="border-t p-6 text-sm text-muted-foreground">Loading invoices…</p>}
        {invoices.isError && (
          <div className="space-y-3 border-t p-6">
            <p role="alert">{invoiceError(invoices.error, 'Could not load invoices.')}</p>
            <Button variant="outline" onClick={() => void invoices.refetch()}>Try again</Button>
          </div>
        )}
        {invoices.isSuccess && page.length === 0 && (
          <p className="border-t p-6 text-sm text-muted-foreground">
            {offset > 0 ? 'No invoices on this page.' : q ? 'No matching invoices.' : 'No invoices yet.'}
          </p>
        )}
        {invoices.isSuccess && page.length > 0 && (
          <div className="overflow-x-auto border-t">
            <table className="w-full min-w-[54rem] text-left text-sm">
              <caption className="sr-only">Invoice register</caption>
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={cell}>
                    <input type="checkbox" aria-label="Select all invoices on this page" checked={allSelected}
                      ref={(element) => { if (element) element.indeterminate = !allSelected && selectedIds.length > 0 }}
                      className="size-4 accent-primary"
                      onChange={(event) => setSelection(event.target.checked ? page.map(({ id }) => id) : [])} />
                  </th>
                  <th scope="col" className={cell}>Invoice</th>
                  <th scope="col" className={cell}>Issue date</th>
                  <th scope="col" className={cell}>Purchase order</th>
                  <th scope="col" className={cell}>Source document</th>
                  <th scope="col" className={cell + ' text-right'}>Total</th>
                  <th scope="col" className={cell}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {page.map((invoice) => (
                  <tr key={invoice.id} className="align-top hover:bg-muted/30">
                    <td className={cell}>
                      <input type="checkbox" aria-label={`Select ${invoiceName(invoice)}`} checked={selection.includes(invoice.id)}
                        className="size-4 accent-primary"
                        onChange={(event) => setSelection(event.target.checked
                          ? [...selection, invoice.id] : selection.filter((id) => id !== invoice.id))} />
                    </td>
                    <th scope="row" className={cell + ' max-w-56 break-words font-medium'}>
                      {invoiceName(invoice)}
                      {invoice.name && invoice.data.invoice_number && (
                        <span className="block text-xs font-normal text-muted-foreground">{invoice.data.invoice_number}</span>
                      )}
                      {invoice.review && <span className="block text-xs font-normal text-muted-foreground">Needs review</span>}
                    </th>
                    <td className={cell + ' max-w-32 break-words text-muted-foreground'}>{invoice.data.invoice_date || '—'}</td>
                    <td className={cell + ' max-w-32 break-words text-muted-foreground'}>{invoice.purchase_order || '—'}</td>
                    <td className={cell + ' max-w-40 break-words text-muted-foreground'}>{invoice.document_name || '—'}</td>
                    <td className={cell + ' max-w-32 break-words text-right tabular-nums'}>
                      {[invoice.data.total, invoice.data.currency].filter(Boolean).join(' ') || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-0.5">
                        <Button variant="ghost" size="sm" nativeButton={false} role="link" render={<Link to={invoicePreviewPath(invoice.id)} />}>
                          <Eye aria-hidden="true" /> Preview
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="Edit" title="Edit" nativeButton={false} role="link"
                          render={<Link to={invoiceEditPath(invoice.id)} />}>
                          <Pencil aria-hidden="true" />
                        </Button>
                        <InvoiceDownload id={invoice.id} invoiceNumber={invoice.data.invoice_number} iconOnly />
                        <Button variant="ghost" size="icon" aria-label="Delete" title="Delete" onClick={() => {
                          deletion.reset()
                          setConfirmation({ request: { id: invoice.id }, label: `Delete ${invoiceName(invoice)}?` })
                        }}>
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {invoices.isSuccess && (count > 0 || offset > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <span className="text-sm tabular-nums text-muted-foreground">
              {page.length > 0 ? `${offset + 1}–${offset + page.length} of ${count}` : `0 of ${count}`}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" disabled={offset === 0} onClick={() => changePage(offset - pageSize)}>Previous</Button>
              <Button variant="outline" disabled={offset + pageSize >= count || offset >= maxOffset}
                onClick={() => changePage(offset + pageSize)}>Next</Button>
            </div>
          </div>
        )}
      </div>
      <AlertDialog.Root open={Boolean(confirmation)} onOpenChange={(open) => {
        if (!open && !deletion.isPending) setConfirmation(undefined)
      }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/45" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-1/2 space-y-4 rounded-xl border bg-popover p-6 text-popover-foreground shadow-lg">
            <AlertDialog.Title className="break-words text-lg font-semibold">{confirmation?.label}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              This permanently deletes the invoice records. Any source documents remain available.
            </AlertDialog.Description>
            {deletion.isError && <p role="alert" className="text-sm text-destructive">{invoiceError(deletion.error, 'Could not delete invoices.')}</p>}
            <div className="flex justify-end gap-2">
              <AlertDialog.Close render={<Button variant="outline" disabled={deletion.isPending} />}>Cancel</AlertDialog.Close>
              <Button variant="destructive" disabled={deletion.isPending} onClick={() => void confirmDelete()}>
                {deletion.isPending ? 'Deleting…' : 'Confirm delete'}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </section>
  )
}
