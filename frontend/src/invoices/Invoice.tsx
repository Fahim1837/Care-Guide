import { Download, FileText, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import DeleteConfirmation from '@/components/ui/delete-confirmation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { invoiceEditPath, invoicePreviewPath, routes } from '@/lib/routes'
import { invoiceError, type InvoiceDeletion, type InvoiceSummary } from './invoicesServices'
import { useDeleteInvoices, useDownloadInvoice, useInvoices } from './useInvoices'
import { formatInvoiceDate, formatInvoiceTotal, invoiceName, invoicePageClass, invoiceSourcePath, missingValue } from './invoicePresentation'

const pageSize = 25
const maxOffset = 100_000
const cell = 'min-w-0 wrap-anywhere xl:px-3 xl:py-3.5'

function InvoiceActions({ invoice, search, onDelete }: { invoice: InvoiceSummary; search: string; onDelete: () => void }) {
  const navigate = useNavigate()
  const download = useDownloadInvoice(invoice.id, invoice.data.invoice_number)
  return (
    <div onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button className="size-10" variant="ghost" size="icon" aria-label={`Invoice actions for ${invoiceName(invoice)}`} />}>
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          <DropdownMenuItem onClick={() => void navigate(invoiceEditPath(invoice.id) + search)}><Pencil aria-hidden="true" /> {invoice.review || invoice.classification === 'excluded' ? 'Open review' : 'Edit'}</DropdownMenuItem>
          {invoice.classification !== 'excluded' && <DropdownMenuItem onClick={() => void navigate(invoicePreviewPath(invoice.id) + search)}>
            <FileText aria-hidden="true" /> Preview
          </DropdownMenuItem>}
          {invoice.classification !== 'excluded' && <DropdownMenuItem disabled={download.isPending} onClick={() => download.mutate()}>
            <Download aria-hidden="true" /> Download PDF
          </DropdownMenuItem>}
          <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 aria-hidden="true" /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {download.isError && <p className="text-xs text-destructive" role="alert">{invoiceError(download.error, 'Could not download the invoice.')}</p>}
    </div>
  )
}

export default function Invoice() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q')?.trim().slice(0, 200) ?? ''
  const excluded = params.get('excluded') === 'true'
  const review = !excluded && params.get('review') === 'true'
  const requestedOffset = Number(params.get('offset'))
  const offset = Number.isInteger(requestedOffset) && requestedOffset >= 0 && requestedOffset <= maxOffset ? requestedOffset : 0
  const [selected, setSelected] = useState<{ key: string; ids: string[] }>()
  const [confirmation, setConfirmation] = useState<{ request: InvoiceDeletion; label: string }>()
  const [removed, setRemoved] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const saved = (location.state as { invoiceNotice?: string } | null)?.invoiceNotice
  const selection = selected?.key === location.key ? selected.ids : []
  const invoices = useInvoices({ q, offset, limit: pageSize, review, excluded })
  const deletion = useDeleteInvoices()
  const page = invoices.data?.results ?? []
  const count = invoices.data?.count ?? 0
  const selectedIds = page.filter(({ id }) => selection.includes(id)).map(({ id }) => id)
  const allSelected = page.length > 0 && page.length === selectedIds.length

  function setSelection(ids: string[]) {
    setSelected({ key: location.key, ids })
  }

  function updateRegister(next: { q?: string; offset?: number; filter?: 'all' | 'review' | 'excluded' }) {
    const search = new URLSearchParams()
    const value = next.q ?? q
    const filter = next.filter ?? (excluded ? 'excluded' : review ? 'review' : 'all')
    if (value) search.set('q', value)
    if (filter !== 'all') search.set(filter, 'true')
    if (next.offset) search.set('offset', String(next.offset))
    setSelection([])
    setParams(search)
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
    setSelection(selection.filter((id) => !ids.includes(id)))
    if (offset >= nextCount && offset > 0) {
      updateRegister({ offset: Math.max(0, Math.floor((nextCount - 1) / pageSize) * pageSize) })
    }
    setRemoved(ids.length === 1 ? 'Invoice deleted.' : `${ids.length} invoices deleted.`)
  }

  return (
    <section className={invoicePageClass}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Invoices</h1>
        <Button size="lg" nativeButton={false} role="link" render={<Link to={routes.invoiceNew + location.search} />}>
          <Plus aria-hidden="true" /> Create invoice
        </Button>
      </div>
      {(removed || saved) && (
        <p key={removed || saved} role="status" className="text-sm font-medium text-primary motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
          {removed || saved}
        </p>
      )}
      <div className="rounded-xl border bg-card text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex gap-1" role="group" aria-label="Filter invoices">
            {([
              { value: 'all', label: 'All', active: !review && !excluded, count: invoices.data?.total_count },
              { value: 'review', label: 'Needs review', active: review, count: invoices.data?.review_count },
              { value: 'excluded', label: 'Excluded', active: excluded, count: invoices.data?.excluded_count },
            ] as const).map(({ value, label, active, count: filterCount }) => (
              <Button key={label} variant={active ? 'secondary' : 'ghost'} aria-pressed={active}
                className={active ? 'h-10 text-primary' : 'h-10'}
                onClick={() => updateRegister({ filter: value })}>
                {label}{filterCount !== undefined && ` (${filterCount})`}
              </Button>
            ))}
          </div>
          <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto" onSubmit={(event) => {
            event.preventDefault()
            const search = new FormData(event.currentTarget).get('q')
            updateRegister({ q: typeof search === 'string' ? search.trim() : '' })
          }}>
            <div className="relative min-w-0 flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input key={q} type="search" name="q" aria-label="Search invoices" placeholder="Search invoices" className="h-10 pl-8 sm:w-56"
                defaultValue={q} maxLength={200} />
            </div>
            <Button type="submit" variant="outline" className="h-10">Search</Button>
            {q && invoices.isSuccess && <span role="status" className="text-sm text-muted-foreground">{count} {count === 1 ? 'result' : 'results'}</span>}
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
            <p>{offset > 0 ? 'No records on this page.' : q ? 'No matching invoices.' : excluded ? 'No excluded source sections.' : review ? 'No invoices need review.' : 'No invoices yet.'}</p>
            {offset || q || review || excluded
              ? <Button variant="outline" onClick={() => updateRegister({ q: '', filter: 'all' })}>Show all invoices</Button>
              : <Link to={routes.invoiceNew + location.search} className="font-medium text-primary underline-offset-4 hover:underline">Create your first invoice</Link>}
          </div>
        )}
        {invoices.isSuccess && page.length > 0 && (
          <div className="border-t">
            <table role="table" className="w-full text-left text-sm max-xl:block xl:table-fixed">
              <caption className="sr-only">Invoice register</caption>
              <thead role="rowgroup" className="bg-muted/60 text-sm text-foreground max-xl:block [&_th]:font-bold">
                <tr>
                  <th scope="col" className="w-11 p-2.5">
                    <input type="checkbox" aria-label="Select all invoices on this page" checked={allSelected}
                      ref={(element) => { if (element) element.indeterminate = !allSelected && selectedIds.length > 0 }}
                      className="size-5 accent-primary"
                      onChange={(event) => setSelection(event.target.checked ? page.map(({ id }) => id) : [])} />
                  </th>
                  <th scope="col" className={cell + ' max-xl:sr-only xl:w-[19%]'}>Invoice</th>
                  <th scope="col" className={cell + ' max-xl:sr-only'}>Supplier</th>
                  <th scope="col" className={cell + ' max-xl:sr-only'}>Customer</th>
                  <th scope="col" className={cell + ' max-xl:sr-only xl:w-[16%]'}>Source</th>
                  <th scope="col" className={cell + ' max-xl:sr-only xl:w-[12%]'}>Issue date</th>
                  <th scope="col" className={cell + ' max-xl:sr-only xl:w-[15%]'}>Review</th>
                  <th scope="col" className={cell + ' text-right max-xl:sr-only xl:w-[13%]'}>Total</th>
                  <th scope="col" className="w-12 max-xl:sr-only"><span className="sr-only">Actions</span></th>
                  <td className="text-xs text-muted-foreground xl:hidden" aria-hidden="true">Select all on this page</td>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y max-xl:block">
                {page.map((invoice) => {
                  const flagged = invoice.review || invoice.classification === 'excluded'
                  const reasons = invoice.review_reasons ?? []
                  const reviewLabel = [
                    reasons.includes('classification') && 'Source section to classify',
                    reasons.includes('mismatch') && 'Conflicting source values',
                    reasons.includes('duplicate') && 'Duplicate source record',
                    reasons.includes('validation') && invoice.issues[0],
                  ].filter(Boolean).join(' · ')
                  const edit = invoiceEditPath(invoice.id) + location.search
                  const target = flagged ? edit : invoicePreviewPath(invoice.id) + location.search
                  const source = invoiceSourcePath(invoice)
                  return (
                  <tr role="row" key={invoice.id} className="cursor-pointer align-middle transition-colors hover:bg-muted/40 max-xl:grid max-xl:grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,0.85fr)_2.25rem] max-xl:items-start max-xl:gap-x-2 max-xl:gap-y-2 max-xl:px-3 max-xl:py-3"
                    onClick={(event) => {
                      if (!(event.target as Element).closest('a, button, input, label')) void navigate(target)
                    }}>
                    <td role="cell" className="lg:px-2.5">
                      <label className="flex h-8 cursor-pointer items-center">
                      <input type="checkbox" aria-label={`Select ${invoiceName(invoice)}`} checked={selection.includes(invoice.id)}
                        className="size-5 accent-primary"
                        onChange={(event) => setSelection(event.target.checked
                          ? [...selection, invoice.id] : selection.filter((id) => id !== invoice.id))} />
                      </label>
                    </td>
                    <th scope="row" role="rowheader" className={cell + ' max-xl:pt-1.5'}>
                      <Link to={target} className="font-semibold text-primary hover:underline">{invoiceName(invoice)}</Link>
                      {invoice.name && invoice.data.invoice_number && invoice.name !== invoice.data.invoice_number && (
                        <span className="block text-xs font-normal text-muted-foreground">{invoice.name}</span>
                      )}
                      {invoice.purchase_order && <span className="block text-xs font-normal text-muted-foreground">PO {invoice.purchase_order}</span>}
                    </th>
                    <td role="cell" className={cell + ' max-xl:col-start-2 max-xl:row-start-2'}>
                      <span className="block text-xs text-muted-foreground xl:hidden">Supplier</span>{invoice.data.supplier || missingValue}
                    </td>
                    <td role="cell" className={cell + ' max-xl:col-span-2 max-xl:col-start-3 max-xl:row-start-2'}>
                      <span className="block text-xs text-muted-foreground xl:hidden">Customer</span>{invoice.data.customer || missingValue}
                    </td>
                    <td role="cell" className={cell + ' text-xs max-xl:col-span-3 max-xl:col-start-2 max-xl:row-start-4'}>
                      {source ? <Link to={source} className="text-primary hover:underline">
                        <span className="block font-medium">{invoice.document_name || 'Source document'}</span>
                        {invoice.source_location?.label && <span className="text-muted-foreground">{invoice.source_location.label}</span>}
                      </Link> : <span className="text-muted-foreground">Manual entry</span>}
                    </td>
                    <td role="cell" className={cell + ' text-muted-foreground max-xl:col-start-2 max-xl:row-start-3'}>{formatInvoiceDate(invoice.data.invoice_date)}</td>
                    <td role="cell" className={cell + ' max-xl:col-span-2 max-xl:col-start-3 max-xl:row-start-3'}>
                      {flagged ? <div className="space-y-1">
                        <Link to={edit} className="inline-flex min-h-8 items-center rounded-md bg-amber-100 px-2 font-semibold text-amber-950 hover:underline dark:bg-amber-900/50 dark:text-amber-200">Review</Link>
                        <p className="text-xs text-muted-foreground">
                          {invoice.classification === 'excluded' ? 'Excluded source section' : reviewLabel || invoice.issues[0] || 'Needs review'}
                        </p>
                      </div> : <span className="text-xs text-muted-foreground">No issues flagged</span>}
                    </td>
                    <td role="cell" className={cell + ' text-right font-semibold tabular-nums max-xl:col-start-3 max-xl:row-start-1 max-xl:pt-1.5'}>
                      {formatInvoiceTotal(invoice.data)}
                    </td>
                    <td role="cell" className="max-xl:col-start-4 max-xl:row-start-1 xl:pr-1">
                      <InvoiceActions invoice={invoice} search={location.search} onDelete={() => {
                        deletion.reset()
                        setConfirmation({ request: { id: invoice.id }, label: `Delete ${invoiceName(invoice)}?` })
                      }} />
                    </td>
                  </tr>
                  )
                })}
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
              <Button variant="outline" disabled={offset === 0} onClick={() => updateRegister({ offset: Math.max(0, offset - pageSize) })}>Previous</Button>
              <Button variant="outline" disabled={offset + pageSize >= count || offset >= maxOffset}
                onClick={() => updateRegister({ offset: offset + pageSize })}>Next</Button>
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
