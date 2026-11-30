import { ChevronLeft, ExternalLink, Pencil } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { invoiceDocumentReturn } from '@/documents/documentNavigation'
import { invoiceEditPath } from '@/lib/routes'
import InvoiceDownload from './InvoiceDownload'
import { formatInvoiceDate, formatInvoiceTotal, invoiceName, invoicePageClass, invoiceRegisterPath, invoiceSourcePath, missingValue } from './invoicePresentation'
import { invoiceError, invoiceFilename } from './invoicesServices'
import { useInvoice, useInvoicePreview } from './useInvoices'

export default function InvoicePreview() {
  const { invoiceId = '' } = useParams()
  const { search } = useLocation()
  const documentReturn = invoiceDocumentReturn(search)
  const invoice = useInvoice(invoiceId)
  const preview = useInvoicePreview(invoiceId)
  const frame = useRef<HTMLIFrameElement>(null)
  const link = useRef<HTMLAnchorElement>(null)
  const pdf = preview.data

  useEffect(() => {
    if (!pdf) return
    const url = URL.createObjectURL(pdf)
    if (frame.current) frame.current.src = url
    if (link.current) link.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [pdf])

  const record = invoice.data
  const sourcePath = record && invoiceSourcePath(record)
  const excluded = record?.classification === 'excluded'
  const summary = record ? [
    ['Supplier', record.data.supplier || missingValue],
    ['Customer', record.data.customer || missingValue],
    ['Issue date', formatInvoiceDate(record.data.invoice_date)],
    ['Total', formatInvoiceTotal(record.data)],
  ] : []

  return (
    <section className={invoicePageClass}>
      <Button variant="ghost" nativeButton={false} role="link"
        render={<Link to={documentReturn ?? invoiceRegisterPath(search)} state={{ focusResult: Boolean(documentReturn) }} />}>
        <ChevronLeft aria-hidden="true" /> {documentReturn ? 'Back to document' : 'Back to invoices'}
      </Button>
      <header className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1 className="wrap-anywhere text-3xl font-semibold tracking-tight">{record ? invoiceName(record) : 'Invoice preview'}</h1>
            {!excluded && <p className="wrap-anywhere text-sm text-muted-foreground">
              Generated invoice PDF{record && <> · {invoiceFilename(invoiceId, record.data.invoice_number)}</>}
            </p>}
          </div>
          {(record || pdf) && (
            <div className="flex flex-wrap items-start gap-2">
              <Button size="lg" variant="outline" nativeButton={false} role="link" render={<Link to={invoiceEditPath(invoiceId) + search} />}>
                <Pencil aria-hidden="true" /> {excluded ? 'Review source section' : 'Edit invoice'}
              </Button>
              {!excluded && <InvoiceDownload key={invoiceId} id={invoiceId} invoiceNumber={record?.data.invoice_number} />}
              {pdf && <Button size="lg" variant="outline" nativeButton={false} role="link" render={<a ref={link} target="_blank" rel="noreferrer" />}>
                <ExternalLink aria-hidden="true" /> Open PDF in new tab
              </Button>}
            </div>
          )}
        </div>
        {record && <dl className="grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4">
          {summary.map(([label, value]) => <div key={label} className="min-w-0 wrap-anywhere">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={label === 'Total' ? 'font-semibold tabular-nums' : 'text-sm font-medium'}>{value}</dd>
          </div>)}
        </dl>}
        {sourcePath && <Link to={sourcePath} className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">Original source · {record.document_name || 'Source document'}{record.source_location && ` · ${record.source_location.label}`}</span>
        </Link>}
        {invoice.isError && <div className="space-y-2">
          <p role="alert">{invoiceError(invoice.error, 'Could not load invoice details.')}</p>
          <Button variant="outline" onClick={() => void invoice.refetch()}>Retry details</Button>
        </div>}
      </header>
      {!excluded && preview.isPending && <p role="status">Loading invoice PDF…</p>}
      {!excluded && preview.isError && (
        <div className="space-y-3 rounded-xl border bg-card p-5">
          <p role="alert">{invoiceError(preview.error, 'Could not load the invoice preview.')}</p>
          <Button variant="outline" onClick={() => void preview.refetch()}>Retry PDF</Button>
        </div>
      )}
      {pdf && <iframe ref={frame} title="Invoice PDF" className="h-[72vh] min-h-80 w-full rounded-xl border bg-muted" />}
    </section>
  )
}
