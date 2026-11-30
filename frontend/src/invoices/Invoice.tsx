import { Download, FileText, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import DeleteConfirmation from '@/components/ui/delete-confirmation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { invoiceEditPath, invoicePreviewPath, routes } from '@/lib/routes'
import { invoiceError, type InvoiceDeletion, type InvoiceSummary } from './invoicesServices'
import { useDeleteInvoices, useDownloadInvoice, useInvoices } from './useInvoices'
import { issueDate } from './invoiceSchema'

const pageSize = 25
const maxOffset = 100_000
const cell = 'px-4 py-3'
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function formatDate(value?: string | null) {
  return value && issueDate.safeParse(value).success ? shortDate.format(new Date(value)) : value || '—'
}

function InvoiceActions({ invoice, onDelete }: { invoice: InvoiceSummary; onDelete: () => void }) {
  const navigate = useNavigate()
  const download = useDownloadInvoice(invoice.id, invoice.data.invoice_number)
  return (
    <div onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Invoice actions for ${invoiceName(invoice)}`} />}>
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          <DropdownMenuItem onClick={() => void navigate(invoiceEditPath(invoice.id))}><Pencil aria-hidden="true" /> Edit</DropdownMenuItem>
          <DropdownMenuItem disabled={download.isPending} onClick={() => download.mutate()}><Download aria-hidden="true" /> Download PDF</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 aria-hidden="true" /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {download.isError && <p className="text-xs text-destructive" role="alert">{invoiceError(download.error, 'Could not download the invoice.')}</p>}
    </div>
  )
}

function formatTotal({ total, currency }: InvoiceSummary['data']) {
  if (!total) return '—'
  if (currency?.trim().toUpperCase() !== 'USD') return [total, currency].filter(Boolean).join(' ')
  const amount = total.trim().replace(/^USD\s*|\s*USD$/gi, '').replace(/^\$/, '')
  if (/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount)) {
    return dollars.format(Number(amount.replaceAll(',', '')))
  }
  return amount
}

function invoiceName(invoice: InvoiceSummary) {
  return invoice.name || invoice.data.invoice_number || 'Unnamed invoice'
}

export default function Invoice() {
  const [search, setSearch] = useState('')
  const [q, setQuery] = useState('')
  const [review, setReview] = useState(false)
  const [offset, setOffset] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [confirmation, setConfirmation] = useState<{ request: InvoiceDeletion; label: string }>()
  const [removed, setRemoved] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const saved = (location.state as { invoiceNotice?: string } | null)?.invoiceNotice
  const invoices = useInvoices({ q, offset, limit: pageSize, review })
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
    <section className="space-y-6 sm:px-2 lg:px-5 lg:pt-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoices</h1>
          {invoices.data && <p className="mt-1 text-sm text-muted-foreground">
            {invoices.data.total_count} {invoices.data.total_count === 1 ? 'invoice' : 'invoices'} · {invoices.data.review_count} needs review
          </p>}
        </div>
        <Button size="lg" nativeButton={false} role="link" render={<Link to={routes.invoiceNew} />}>
          <Plus aria-hidden="true" /> Create invoice
        </Button>
      </div>
      {(removed || saved) && (
        <p key={removed || saved} role="status" className="text-sm font-medium text-primary motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          {removed || saved}
        </p>
      )}
      <div className="overflow-hidden rounded-xl border bg-card text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex gap-1" role="group" aria-label="Filter invoices">
            {[{ value: false, label: 'All' }, { value: true, label: 'Needs review' }].map(({ value, label }) => (
              <Button key={label} variant={review === value ? 'secondary' : 'ghost'} aria-pressed={review === value}
                className={review === value ? 'text-primary' : undefined}
                onClick={() => { setReview(value); changePage(0) }}>
                {label}
              </Button>
            ))}
          </div>
          <form className="relative w-full sm:max-w-64" onSubmit={(event) => {
            event.preventDefault()
            setQuery(search.trim())
            changePage(0)
          }}>
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Search invoices" placeholder="Search invoices" className="pl-8" value={search}
              maxLength={200} onChange={(event) => setSearch(event.target.value)} />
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
          <div className="flex flex-col items-center gap-3 border-t px-4 py-14 text-center text-sm text-muted-foreground">
            <FileText aria-hidden="true" className="size-7" />
            <p>{offset > 0 ? 'No invoices on this page.' : q ? 'No matching invoices.' : review ? 'No invoices need review.' : 'No invoices yet.'}</p>
            {offset || q || review
              ? <Button variant="outline" onClick={() => { setSearch(''); setQuery(''); setReview(false); changePage(0) }}>Show all invoices</Button>
              : <Link to={routes.invoiceNew} className="font-medium text-primary underline-offset-4 hover:underline">Create your first invoice</Link>}
          </div>
        )}
        {invoices.isSuccess && page.length > 0 && (
          <div className="overflow-x-auto border-t">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <caption className="sr-only">Invoice register</caption>
              <thead className="bg-muted/60 text-sm text-foreground [&_th]:font-bold">
                <tr>
                  <th scope="col" className={cell}>
                    <input type="checkbox" aria-label="Select all invoices on this page" checked={allSelected}
                      ref={(element) => { if (element) element.indeterminate = !allSelected && selectedIds.length > 0 }}
                      className="size-4 accent-primary"
                      onChange={(event) => setSelection(event.target.checked ? page.map(({ id }) => id) : [])} />
                  </th>
                  <th scope="col" className={cell}>Invoice</th>
                  <th scope="col" className={cell}>Customer / Supplier</th>
                  <th scope="col" className={cell}>Issue date</th>
                  <th scope="col" className={cell + ' text-right'}>Total</th>
                  <th scope="col" className="w-14"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {page.map((invoice) => (
                  <tr key={invoice.id} className="cursor-pointer align-middle transition-colors hover:bg-muted/40"
                    onClick={(event) => {
                      if (!(event.target as Element).closest('a, button, input')) void navigate(invoicePreviewPath(invoice.id))
                    }}>
                    <td className={cell + ' w-12'}>
                      <input type="checkbox" aria-label={`Select ${invoiceName(invoice)}`} checked={selection.includes(invoice.id)}
                        className="size-4 accent-primary"
                        onChange={(event) => setSelection(event.target.checked
                          ? [...selection, invoice.id] : selection.filter((id) => id !== invoice.id))} />
                    </td>
                    <th scope="row" className={cell + ' max-w-56 break-words'}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link to={invoicePreviewPath(invoice.id)} className="font-semibold text-primary hover:underline">
                          {invoice.data.invoice_number || invoiceName(invoice)}
                        </Link>
                        {invoice.review && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">Needs review</span>}
                      </div>
                      {invoice.name && invoice.data.invoice_number && invoice.name !== invoice.data.invoice_number && (
                        <span className="block text-xs font-normal text-muted-foreground">{invoice.name}</span>
                      )}
                      {invoice.document_name && <span className="block truncate text-xs font-normal text-muted-foreground" title={invoice.document_name}>{invoice.document_name}</span>}
                    </th>
                    <td className={cell + ' max-w-40 break-words'}>
                      {invoice.data.customer || invoice.data.supplier || '—'}
                      {invoice.purchase_order && <span className="block text-xs text-muted-foreground">PO {invoice.purchase_order}</span>}
                    </td>
                    <td className={cell + ' whitespace-nowrap text-muted-foreground'}>{formatDate(invoice.data.invoice_date)}</td>
                    <td className={cell + ' max-w-32 break-words text-right font-semibold tabular-nums'}>
                      {formatTotal(invoice.data)}
                    </td>
                    <td className="px-3 py-2">
                      <InvoiceActions invoice={invoice} onDelete={() => {
                        deletion.reset()
                        setConfirmation({ request: { id: invoice.id }, label: `Delete ${invoiceName(invoice)}?` })
                      }} />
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
      <DeleteConfirmation title={confirmation?.label} pending={deletion.isPending}
        error={deletion.isError ? invoiceError(deletion.error, 'Could not delete invoices.') : undefined}
        onCancel={() => setConfirmation(undefined)} onConfirm={() => void confirmDelete()}>
        This permanently deletes the invoice records. Any source documents remain available.
      </DeleteConfirmation>
    </section>
  )
}
